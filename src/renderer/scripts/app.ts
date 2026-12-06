interface VaultFieldModel {
  id: string;
  label: string;
  value: string;
  isSecret: boolean;
}

interface VaultItemModel {
  id: string;
  title: string;
  categoryId: string;
  notes: string;
  fields: VaultFieldModel[];
  favorite: boolean;
  highlighted: boolean;
  createdAt: string;
  updatedAt: string;
}

interface VaultCategoryModel {
  id: string;
  name: string;
  icon: string;
}

interface VaultDataModel {
  version: number;
  categories: VaultCategoryModel[];
  items: VaultItemModel[];
  updatedAt: string;
}

interface AppSettingsModel {
  vaultPath: string;
  themeMode: 'dark' | 'light' | 'system';
  customColors: {
    bgBase?: string;
    bgSidebar?: string;
    accent?: string;
    textSecondary?: string;
  };
  windowOpacity: number;
  autoLockMinutes: number;
  clearClipboardSeconds: number;
}

interface Window {
  vaultApi: {
    windowControls: {
      minimize: () => Promise<void>;
      toggleMaximize: () => Promise<boolean>;
      close: () => Promise<void>;
      isMaximized: () => Promise<boolean>;
      setOpacity: (opacity: number) => Promise<void>;
      toggleAlwaysOnTop: () => Promise<boolean>;
      onMaximizeChange: (cb: (maximized: boolean) => void) => void;
    };
    theme: {
      getSystemDark: () => Promise<boolean>;
      onSystemThemeChange: (cb: (isDark: boolean) => void) => void;
    };
    settings: {
      get: () => Promise<AppSettingsModel>;
      update: (partial: Partial<AppSettingsModel>) => Promise<AppSettingsModel>;
    };
    vault: {
      getInfo: () => Promise<{ path: string; exists: boolean }>;
      chooseExistingFile: () => Promise<{ path: string; exists: boolean } | null>;
      chooseNewFileLocation: () => Promise<{ path: string; exists: boolean } | null>;
      moveVaultFile: () => Promise<{ path: string; exists: boolean } | null>;
      createVault: (masterPassword: string, targetPath?: string) => Promise<VaultDataModel>;
      unlockVault: (masterPassword: string) => Promise<VaultDataModel>;
      saveVault: (data: VaultDataModel) => Promise<void>;
      changeMasterPassword: (currentPassword: string, newPassword: string) => Promise<void>;
      lockVault: () => Promise<void>;
      exportBackup: () => Promise<string | null>;
    };
    clipboard: {
      copyText: (text: string, clearAfterSeconds: number) => Promise<void>;
    };
  };
}

(() => {
  const api = window.vaultApi;

  const DEFAULT_DARK_COLORS = {
    bgBase: '#070708',
    bgSidebar: '#111114',
    accent: '#ef4444',
    textSecondary: '#b5b6be'
  };

  const DEFAULT_LIGHT_COLORS = {
    bgBase: '#f4f4f6',
    bgSidebar: '#eaeaef',
    accent: '#ef4444',
    textSecondary: '#4b4c56'
  };

  let settings: AppSettingsModel;
  let systemIsDark = true;
  let vaultData: VaultDataModel | null = null;
  let isCreateMode = false;
  let selectedCategoryId = 'all';
  let activeFilter: 'all' | 'highlighted' | 'favorite' | 'recent' = 'all';
  let searchQuery = '';
  let selectedItemId: string | null = null;
  let editingItemId: string | null = null;
  let revealedFields = new Set<string>();
  let idleTimer: number | null = null;

  const el = <T extends HTMLElement>(id: string): T => {
    const node = document.getElementById(id);
    if (!node) throw new Error(`Elemento #${id} não encontrado.`);
    return node as T;
  };

  const EYE_OPEN_SVG =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_CLOSED_SVG =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  function extractUserErrorMessage(err: unknown, fallback: string): string {
    if (!(err instanceof Error) || !err.message) return fallback;
    return err.message
      .replace(/^Error invoking remote method '[^']+':\s*/i, '')
      .replace(/^Error:\s*/i, '')
      .trim() || fallback;
  }

  function generateId(prefix: string): string {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function generateStrongPassword(length = 16): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*_-';
    const bytes = new Uint32Array(length);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b % chars.length]).join('');
  }

  function applyThemeAndColors(): void {
    const effectiveTheme =
      settings.themeMode === 'system' ? (systemIsDark ? 'dark' : 'light') : settings.themeMode;
    document.documentElement.setAttribute('data-theme', effectiveTheme);

    const rootStyle = document.documentElement.style;
    const defaults = effectiveTheme === 'dark' ? DEFAULT_DARK_COLORS : DEFAULT_LIGHT_COLORS;
    const custom = settings.customColors || {};

    const setOrClear = (cssVar: string, value?: string) => {
      if (value) {
        rootStyle.setProperty(cssVar, value);
      } else {
        rootStyle.removeProperty(cssVar);
      }
    };

    setOrClear('--bg-base', custom.bgBase);
    setOrClear('--bg-sidebar', custom.bgSidebar);
    setOrClear('--bg-surface', custom.bgSidebar);
    setOrClear('--accent', custom.accent);
    setOrClear('--text-secondary', custom.textSecondary);

    const bgBaseInput = el<HTMLInputElement>('color-bg-base');
    const bgSidebarInput = el<HTMLInputElement>('color-bg-sidebar');
    const accentInput = el<HTMLInputElement>('color-accent');
    const textInput = el<HTMLInputElement>('color-text-secondary');

    bgBaseInput.value = custom.bgBase || defaults.bgBase;
    bgSidebarInput.value = custom.bgSidebar || defaults.bgSidebar;
    accentInput.value = custom.accent || defaults.accent;
    textInput.value = custom.textSecondary || defaults.textSecondary;

    document.querySelectorAll<HTMLButtonElement>('#theme-segmented .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.themeChoice === settings.themeMode);
    });
  }

  function resetIdleTimer(): void {
    if (idleTimer !== null) {
      window.clearTimeout(idleTimer);
      idleTimer = null;
    }
    if (!vaultData || settings.autoLockMinutes <= 0) return;

    idleTimer = window.setTimeout(() => {
      void lockCurrentVault();
    }, settings.autoLockMinutes * 60 * 1000);
  }

  async function refreshVaultFileInfo(): Promise<void> {
    const info = await api.vault.getInfo();
    el('unlock-vault-path').textContent = info.path;
    el('sidebar-vault-path').textContent = info.path;
    el('sidebar-vault-path').title = info.path;
    el('settings-vault-path').textContent = info.path;

    const statusBadge = el('vault-file-status');
    if (info.exists) {
      statusBadge.textContent = 'Encontrado';
      statusBadge.className = 'status-badge ok';
      setCreateMode(false);
    } else {
      statusBadge.textContent = 'Novo cofre';
      statusBadge.className = 'status-badge warn';
      setCreateMode(true);
    }
  }

  function setCreateMode(create: boolean): void {
    isCreateMode = create;
    el('unlock-heading').textContent = create ? 'Criar Novo Cofre' : 'Desbloquear Cofre';
    el('unlock-subtitle').textContent = create
      ? 'Defina sua senha mestre para criptografar o arquivo no local escolhido.'
      : 'Digite sua senha mestre para acessar suas senhas, códigos e anotações criptografadas.';
    el('btn-unlock-label').textContent = create ? 'Criar e Abrir Cofre' : 'Desbloquear';
    el('confirm-password-group').classList.toggle('hidden', !create);
    el('btn-toggle-create-mode').textContent = create
      ? 'Abrir cofre existente'
      : '+ Criar novo cofre';
    el('unlock-mode-hint').textContent = create
      ? 'Já possui um arquivo .vlt?'
      : 'Deseja criar um cofre em outra pasta?';
    el('unlock-error').textContent = '';
  }

  async function lockCurrentVault(): Promise<void> {
    await api.vault.lockVault();
    vaultData = null;
    selectedItemId = null;
    revealedFields.clear();
    el('app-shell').classList.add('hidden');
    el('unlock-view').classList.remove('hidden');
    el<HTMLInputElement>('master-password-input').value = '';
    el<HTMLInputElement>('confirm-password-input').value = '';
    el('unlock-error').textContent = '';
    await refreshVaultFileInfo();
    el<HTMLInputElement>('master-password-input').focus();
  }

  function getFilteredItems(): VaultItemModel[] {
    if (!vaultData) return [];
    const query = searchQuery.trim().toLowerCase();

    let list = vaultData.items.filter((item) => {
      if (selectedCategoryId !== 'all' && item.categoryId !== selectedCategoryId) return false;
      if (activeFilter === 'highlighted' && !item.highlighted) return false;
      if (activeFilter === 'favorite' && !item.favorite) return false;
      if (!query) return true;

      const inTitle = item.title.toLowerCase().includes(query);
      const inNotes = item.notes.toLowerCase().includes(query);
      const inFields = item.fields.some(
        (f) =>
          f.label.toLowerCase().includes(query) ||
          (!f.isSecret && f.value.toLowerCase().includes(query))
      );
      return inTitle || inNotes || inFields;
    });

    if (activeFilter === 'recent') {
      list = [...list].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
    }

    return list;
  }

  function renderCategories(): void {
    if (!vaultData) return;
    const container = el('category-list');
    container.innerHTML = '';

    const allCount = vaultData.items.length;
    const allBtn = createCategoryButton('all', 'Todos os itens', allCount);
    container.appendChild(allBtn);

    for (const cat of vaultData.categories) {
      const count = vaultData.items.filter((i) => i.categoryId === cat.id).length;
      container.appendChild(createCategoryButton(cat.id, cat.name, count));
    }
  }

  function createCategoryButton(id: string, name: string, count: number): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `nav-item${selectedCategoryId === id ? ' active' : ''}`;

    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', 'currentColor');
    icon.setAttribute('stroke-width', '2');
    icon.innerHTML =
      id === 'all'
        ? '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'
        : '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>';

    const text = document.createElement('span');
    text.className = 'nav-text';
    text.textContent = name;

    const badge = document.createElement('span');
    badge.className = 'nav-badge';
    badge.textContent = String(count);

    btn.append(icon, text, badge);
    btn.addEventListener('click', () => {
      selectedCategoryId = id;
      const catName =
        id === 'all'
          ? 'Todos os itens'
          : vaultData?.categories.find((c) => c.id === id)?.name || 'Categoria';
      el('section-title').textContent = catName;
      renderAll();
    });

    return btn;
  }

  function renderItemsList(): void {
    const container = el('items-list');
    container.innerHTML = '';

    const items = getFilteredItems();
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const title = document.createElement('div');
      title.className = 'empty-title';
      title.textContent = 'Nenhum item encontrado';
      const sub = document.createElement('div');
      sub.className = 'empty-sub';
      sub.textContent = 'Crie um novo registro ou ajuste a busca/filtro.';
      empty.append(title, sub);
      container.appendChild(empty);
      selectedItemId = null;
      return;
    }

    if (!selectedItemId || !items.some((i) => i.id === selectedItemId)) {
      selectedItemId = items[0].id;
    }

    for (const item of items) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'item-card';
      if (item.id === selectedItemId) card.classList.add('selected');
      if (item.highlighted) card.classList.add('highlighted');

      const avatar = document.createElement('div');
      avatar.className = 'item-avatar';
      avatar.textContent = item.title.slice(0, 2).toUpperCase() || 'VP';

      const meta = document.createElement('div');
      meta.className = 'item-meta';

      const name = document.createElement('div');
      name.className = 'item-name';
      name.textContent = item.title;

      const sub = document.createElement('div');
      sub.className = 'item-sub';
      const firstPublicField = item.fields.find((f) => !f.isSecret && f.value);
      sub.textContent = firstPublicField
        ? `${firstPublicField.label}: ${firstPublicField.value}`
        : `${item.fields.length} campo(s)`;

      meta.append(name, sub);
      card.append(avatar, meta);

      if (item.highlighted) {
        const tag = document.createElement('span');
        tag.className = 'highlight-tag';
        tag.textContent = 'Destaque';
        card.appendChild(tag);
      } else if (item.favorite) {
        const star = document.createElement('span');
        star.className = 'star-icon';
        star.textContent = '★';
        card.appendChild(star);
      }

      card.addEventListener('click', () => {
        selectedItemId = item.id;
        renderItemsList();
        renderDetailPanel();
      });

      container.appendChild(card);
    }
  }

  function renderDetailPanel(): void {
    const panel = el('detail-panel');
    panel.innerHTML = '';

    const item = vaultData?.items.find((i) => i.id === selectedItemId) || null;
    if (!item || !vaultData) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const title = document.createElement('div');
      title.className = 'empty-title';
      title.textContent = 'Selecione ou crie um item';
      const sub = document.createElement('div');
      sub.className = 'empty-sub';
      sub.textContent = 'Salve logins, códigos de recuperação, chaves de API ou qualquer par Label + Valor.';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-primary';
      btn.textContent = '+ Novo item';
      btn.addEventListener('click', () => openItemModal(null));
      empty.append(title, sub, btn);
      panel.appendChild(empty);
      return;
    }

    const header = document.createElement('div');
    header.className = 'detail-header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'detail-title-group';

    const avatar = document.createElement('div');
    avatar.className = 'detail-avatar';
    avatar.textContent = item.title.slice(0, 2).toUpperCase() || 'VP';

    const titleWrap = document.createElement('div');
    const titleEl = document.createElement('h3');
    titleEl.className = 'detail-title';
    titleEl.textContent = item.title;

    const catBadge = document.createElement('span');
    catBadge.className = 'detail-category';
    catBadge.textContent =
      vaultData.categories.find((c) => c.id === item.categoryId)?.name || 'Sem categoria';

    titleWrap.append(titleEl, catBadge);
    titleGroup.append(avatar, titleWrap);

    const actions = document.createElement('div');
    actions.className = 'detail-actions';

    const highlightBtn = document.createElement('button');
    highlightBtn.type = 'button';
    highlightBtn.className = `action-chip${item.highlighted ? ' active-highlight' : ''}`;
    highlightBtn.textContent = item.highlighted ? '★ Destaque' : '☆ Destacar';
    highlightBtn.addEventListener('click', () => void toggleItemFlag(item.id, 'highlighted'));

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = `action-chip${item.favorite ? ' active-favorite' : ''}`;
    favBtn.textContent = item.favorite ? '★ Favorito' : '☆ Favoritar';
    favBtn.addEventListener('click', () => void toggleItemFlag(item.id, 'favorite'));

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'action-chip';
    editBtn.textContent = 'Editar';
    editBtn.addEventListener('click', () => openItemModal(item));

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'action-chip';
    deleteBtn.style.color = 'var(--danger)';
    deleteBtn.textContent = 'Excluir';
    deleteBtn.addEventListener('click', () => void deleteItem(item.id));

    actions.append(highlightBtn, favBtn, editBtn, deleteBtn);
    header.append(titleGroup, actions);
    panel.appendChild(header);

    const fieldsList = document.createElement('div');
    fieldsList.className = 'fields-list';

    for (const field of item.fields) {
      const row = document.createElement('div');
      row.className = 'field-row';

      const info = document.createElement('div');
      info.className = 'field-info';

      const labelEl = document.createElement('div');
      labelEl.className = 'field-label';
      labelEl.textContent = field.label;

      const valueEl = document.createElement('div');
      valueEl.className = `field-value${field.isSecret ? ' mono' : ''}`;
      const isRevealed = revealedFields.has(field.id);
      valueEl.textContent = field.isSecret && !isRevealed ? '••••••••••••••••' : field.value;

      info.append(labelEl, valueEl);

      const fieldActions = document.createElement('div');
      fieldActions.className = 'field-actions';

      if (field.isSecret) {
        const eyeBtn = document.createElement('button');
        eyeBtn.type = 'button';
        eyeBtn.className = 'eye-btn';
        eyeBtn.title = isRevealed ? 'Ocultar' : 'Revelar';
        eyeBtn.innerHTML = isRevealed ? EYE_CLOSED_SVG : EYE_OPEN_SVG;
        eyeBtn.addEventListener('click', () => {
          if (revealedFields.has(field.id)) {
            revealedFields.delete(field.id);
          } else {
            revealedFields.add(field.id);
          }
          renderDetailPanel();
        });
        fieldActions.appendChild(eyeBtn);
      }

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'copy-btn';
      copyBtn.textContent = 'Copiar';
      copyBtn.addEventListener('click', async () => {
        await api.clipboard.copyText(field.value, settings.clearClipboardSeconds);
        copyBtn.classList.add('copied');
        copyBtn.textContent = '✓ Copiado!';
        window.setTimeout(() => {
          copyBtn.classList.remove('copied');
          copyBtn.textContent = 'Copiar';
        }, 1800);
      });

      fieldActions.appendChild(copyBtn);
      row.append(info, fieldActions);
      fieldsList.appendChild(row);
    }

    panel.appendChild(fieldsList);

    if (item.notes.trim()) {
      const notesBox = document.createElement('div');
      notesBox.className = 'notes-box';
      const notesLabel = document.createElement('div');
      notesLabel.className = 'field-label';
      notesLabel.textContent = 'Observações';
      const notesText = document.createElement('div');
      notesText.className = 'notes-text';
      notesText.textContent = item.notes;
      notesBox.append(notesLabel, notesText);
      panel.appendChild(notesBox);
    }
  }

  function renderAll(): void {
    renderCategories();
    renderItemsList();
    renderDetailPanel();
  }

  async function persistVault(): Promise<void> {
    if (!vaultData) return;
    await api.vault.saveVault(vaultData);
  }

  async function toggleItemFlag(itemId: string, flag: 'favorite' | 'highlighted'): Promise<void> {
    if (!vaultData) return;
    const item = vaultData.items.find((i) => i.id === itemId);
    if (!item) return;
    item[flag] = !item[flag];
    item.updatedAt = new Date().toISOString();
    await persistVault();
    renderAll();
  }

  async function deleteItem(itemId: string): Promise<void> {
    if (!vaultData) return;
    const item = vaultData.items.find((i) => i.id === itemId);
    if (!item) return;
    if (!window.confirm(`Deseja excluir "${item.title}" permanentemente?`)) return;

    vaultData.items = vaultData.items.filter((i) => i.id !== itemId);
    await persistVault();
    renderAll();
  }

  function addFieldEditorRow(label = '', value = '', isSecret = false): void {
    const container = el('field-editor-list');
    const row = document.createElement('div');
    row.className = 'field-editor-row';

    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'mini-input field-edit-label';
    labelInput.placeholder = 'Label (ex: Site)';
    labelInput.value = label;

    const valueInput = document.createElement('input');
    valueInput.type = 'text';
    valueInput.className = 'mini-input field-edit-value';
    valueInput.placeholder = 'Valor / Texto / Senha';
    valueInput.value = value;

    const secretLabel = document.createElement('label');
    secretLabel.className = 'checkbox-chip';
    const secretCheck = document.createElement('input');
    secretCheck.type = 'checkbox';
    secretCheck.className = 'field-edit-secret';
    secretCheck.checked = isSecret;
    const secretSpan = document.createElement('span');
    secretSpan.textContent = 'Secreto';
    secretLabel.append(secretCheck, secretSpan);

    const genBtn = document.createElement('button');
    genBtn.type = 'button';
    genBtn.className = 'btn-ghost-sm';
    genBtn.title = 'Gerar senha forte';
    genBtn.textContent = 'Gerar';
    genBtn.addEventListener('click', () => {
      valueInput.value = generateStrongPassword(16);
      secretCheck.checked = true;
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'icon-action';
    removeBtn.title = 'Remover campo';
    removeBtn.textContent = '✕';
    removeBtn.addEventListener('click', () => row.remove());

    row.append(labelInput, valueInput, secretLabel, genBtn, removeBtn);
    container.appendChild(row);
  }

  function openItemModal(item: VaultItemModel | null): void {
    if (!vaultData) return;
    editingItemId = item ? item.id : null;
    el('item-modal-title').textContent = item ? 'Editar item' : 'Novo item';
    el<HTMLInputElement>('item-title-input').value = item ? item.title : '';
    el<HTMLTextAreaElement>('item-notes-input').value = item ? item.notes : '';
    el<HTMLInputElement>('item-highlight-check').checked = item ? item.highlighted : false;
    el<HTMLInputElement>('item-favorite-check').checked = item ? item.favorite : false;
    el('item-form-error').textContent = '';

    const catSelect = el<HTMLSelectElement>('item-category-select');
    catSelect.innerHTML = '';
    for (const cat of vaultData.categories) {
      const opt = document.createElement('option');
      opt.value = cat.id;
      opt.textContent = cat.name;
      catSelect.appendChild(opt);
    }
    catSelect.value =
      item?.categoryId ||
      (selectedCategoryId !== 'all' ? selectedCategoryId : vaultData.categories[0]?.id || '');

    const list = el('field-editor-list');
    list.innerHTML = '';
    if (item && item.fields.length > 0) {
      for (const f of item.fields) {
        addFieldEditorRow(f.label, f.value, f.isSecret);
      }
    } else {
      addFieldEditorRow('Site', '', false);
      addFieldEditorRow('Senha', '', true);
    }

    el('item-modal').classList.remove('hidden');
    el<HTMLInputElement>('item-title-input').focus();
  }

  function closeItemModal(): void {
    el('item-modal').classList.add('hidden');
  }

  function openSettingsModal(): void {
    el('settings-vault-path').textContent = settings.vaultPath;
    const opacityPct = Math.round((settings.windowOpacity ?? 0.98) * 100);
    el<HTMLInputElement>('settings-opacity').value = String(opacityPct);
    el('opacity-value-label').textContent = `${opacityPct}%`;
    el<HTMLInputElement>('settings-autolock').value = String(settings.autoLockMinutes);
    el<HTMLInputElement>('settings-clipboard').value = String(settings.clearClipboardSeconds);
    applyThemeAndColors();
    el('settings-modal').classList.remove('hidden');
  }

  function bindEvents(): void {
    el('win-pin').addEventListener('click', async () => {
      const pinned = await api.windowControls.toggleAlwaysOnTop();
      const pinBtn = el('win-pin');
      pinBtn.classList.toggle('pin-active', pinned);
      pinBtn.setAttribute('aria-pressed', String(pinned));
      pinBtn.title = pinned
        ? 'Desafixar da frente dos outros programas'
        : 'Fixar sempre na frente dos outros programas';
    });
    el('win-min').addEventListener('click', () => void api.windowControls.minimize());
    el('win-max').addEventListener('click', () => void api.windowControls.toggleMaximize());
    el('win-close').addEventListener('click', () => void api.windowControls.close());

    el('btn-toggle-master-eye').addEventListener('click', () => {
      const input = el<HTMLInputElement>('master-password-input');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      el('btn-toggle-master-eye').innerHTML = show ? EYE_CLOSED_SVG : EYE_OPEN_SVG;
    });

    el('btn-choose-vault').addEventListener('click', async () => {
      const updated = isCreateMode
        ? await api.vault.chooseNewFileLocation()
        : await api.vault.chooseExistingFile();
      if (updated) {
        settings = await api.settings.get();
        await refreshVaultFileInfo();
      }
    });

    el('btn-toggle-create-mode').addEventListener('click', () => {
      setCreateMode(!isCreateMode);
    });

    el('unlock-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const errorEl = el('unlock-error');
      errorEl.textContent = '';

      const password = el<HTMLInputElement>('master-password-input').value;
      const confirm = el<HTMLInputElement>('confirm-password-input').value;

      if (isCreateMode && password !== confirm) {
        errorEl.textContent = 'As senhas digitadas não coincidem.';
        return;
      }

      const submitBtn = el<HTMLButtonElement>('btn-unlock-submit');
      submitBtn.disabled = true;
      try {
        vaultData = isCreateMode
          ? await api.vault.createVault(password)
          : await api.vault.unlockVault(password);

        el('unlock-view').classList.add('hidden');
        el('app-shell').classList.remove('hidden');
        renderAll();
        resetIdleTimer();
      } catch (err) {
        errorEl.textContent = extractUserErrorMessage(err, 'Erro ao abrir o cofre.');
      } finally {
        submitBtn.disabled = false;
      }
    });

    el('search-input').addEventListener('input', (ev) => {
      searchQuery = (ev.target as HTMLInputElement).value;
      renderItemsList();
      renderDetailPanel();
    });

    document.querySelectorAll<HTMLButtonElement>('.filter-pills .pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('.filter-pills .pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        activeFilter = (pill.dataset.filter as typeof activeFilter) || 'all';
        renderItemsList();
        renderDetailPanel();
      });
    });

    el('btn-new-item').addEventListener('click', () => openItemModal(null));
    el('btn-close-item-modal').addEventListener('click', closeItemModal);
    el('btn-cancel-item-modal').addEventListener('click', closeItemModal);
    el('btn-add-field-row').addEventListener('click', () => addFieldEditorRow());

    document.querySelectorAll<HTMLButtonElement>('[data-template]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const list = el('field-editor-list');
        list.innerHTML = '';
        const tpl = btn.dataset.template;
        if (tpl === 'login') {
          addFieldEditorRow('Site', '', false);
          addFieldEditorRow('Usuário / E-mail', '', false);
          addFieldEditorRow('Senha', '', true);
        } else if (tpl === 'api') {
          addFieldEditorRow('Serviço', '', false);
          addFieldEditorRow('Chave / Token', '', true);
          addFieldEditorRow('Ambiente', 'Produção', false);
        } else {
          addFieldEditorRow('Descrição', '', false);
          addFieldEditorRow('Código / PIN', '', true);
        }
      });
    });

    el('item-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!vaultData) return;

      const title = el<HTMLInputElement>('item-title-input').value.trim();
      const categoryId = el<HTMLSelectElement>('item-category-select').value;
      const notes = el<HTMLTextAreaElement>('item-notes-input').value.trim();
      const highlighted = el<HTMLInputElement>('item-highlight-check').checked;
      const favorite = el<HTMLInputElement>('item-favorite-check').checked;

      const rows = Array.from(document.querySelectorAll<HTMLElement>('#field-editor-list .field-editor-row'));
      const fields: VaultFieldModel[] = [];

      for (const row of rows) {
        const label = row.querySelector<HTMLInputElement>('.field-edit-label')?.value.trim() || '';
        const value = row.querySelector<HTMLInputElement>('.field-edit-value')?.value || '';
        const isSecret = row.querySelector<HTMLInputElement>('.field-edit-secret')?.checked || false;
        if (label || value) {
          fields.push({
            id: generateId('fld'),
            label: label || 'Campo',
            value,
            isSecret
          });
        }
      }

      if (!title || fields.length === 0) {
        el('item-form-error').textContent = 'Informe um título e pelo menos um campo (Label + Valor).';
        return;
      }

      const now = new Date().toISOString();
      if (editingItemId) {
        const existing = vaultData.items.find((i) => i.id === editingItemId);
        if (existing) {
          existing.title = title;
          existing.categoryId = categoryId;
          existing.notes = notes;
          existing.fields = fields;
          existing.highlighted = highlighted;
          existing.favorite = favorite;
          existing.updatedAt = now;
        }
      } else {
        const newItem: VaultItemModel = {
          id: generateId('itm'),
          title,
          categoryId,
          notes,
          fields,
          highlighted,
          favorite,
          createdAt: now,
          updatedAt: now
        };
        vaultData.items.unshift(newItem);
        selectedItemId = newItem.id;
      }

      await persistVault();
      closeItemModal();
      renderAll();
    });

    el('btn-new-category').addEventListener('click', () => {
      el<HTMLInputElement>('category-name-input').value = '';
      el('category-form-error').textContent = '';
      el('category-modal').classList.remove('hidden');
      el<HTMLInputElement>('category-name-input').focus();
    });
    el('btn-close-category-modal').addEventListener('click', () => el('category-modal').classList.add('hidden'));
    el('btn-cancel-category-modal').addEventListener('click', () => el('category-modal').classList.add('hidden'));

    el('category-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!vaultData) return;
      const name = el<HTMLInputElement>('category-name-input').value.trim();
      if (!name) {
        el('category-form-error').textContent = 'Informe um nome para a categoria.';
        return;
      }
      const newCat: VaultCategoryModel = { id: generateId('cat'), name, icon: 'folder' };
      vaultData.categories.push(newCat);
      await persistVault();
      el('category-modal').classList.add('hidden');
      renderCategories();
    });

    el('btn-open-settings').addEventListener('click', openSettingsModal);
    el('btn-sidebar-settings-path').addEventListener('click', openSettingsModal);
    el('btn-close-settings-modal').addEventListener('click', () => el('settings-modal').classList.add('hidden'));
    el('btn-close-settings-done').addEventListener('click', () => el('settings-modal').classList.add('hidden'));

    document.querySelectorAll<HTMLButtonElement>('#theme-segmented .seg-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const choice = btn.dataset.themeChoice as AppSettingsModel['themeMode'];
        settings = await api.settings.update({ themeMode: choice });
        applyThemeAndColors();
      });
    });

    const colorBindings: Array<[string, keyof AppSettingsModel['customColors']]> = [
      ['color-bg-base', 'bgBase'],
      ['color-bg-sidebar', 'bgSidebar'],
      ['color-accent', 'accent'],
      ['color-text-secondary', 'textSecondary']
    ];

    for (const [inputId, key] of colorBindings) {
      el<HTMLInputElement>(inputId).addEventListener('input', async (ev) => {
        const val = (ev.target as HTMLInputElement).value;
        settings = await api.settings.update({
          customColors: { ...settings.customColors, [key]: val }
        });
        applyThemeAndColors();
      });
    }

    el('btn-reset-colors').addEventListener('click', async () => {
      settings = await api.settings.update({ customColors: {} });
      applyThemeAndColors();
    });

    el('btn-settings-move-vault').addEventListener('click', async () => {
      try {
        const moved = await api.vault.moveVaultFile();
        if (moved) {
          settings = await api.settings.get();
          await refreshVaultFileInfo();
        }
      } catch (err) {
        window.alert(extractUserErrorMessage(err, 'Não foi possível mover o arquivo do cofre.'));
      }
    });

    el('btn-settings-export-backup').addEventListener('click', async () => {
      try {
        const exported = await api.vault.exportBackup();
        if (exported) {
          window.alert(`Backup criptografado salvo em:\n${exported}`);
        }
      } catch (err) {
        window.alert(extractUserErrorMessage(err, 'Não foi possível exportar o backup do cofre.'));
      }
    });

    el<HTMLInputElement>('settings-opacity').addEventListener('input', (ev) => {
      const pct = Number((ev.target as HTMLInputElement).value);
      el('opacity-value-label').textContent = `${pct}%`;
      void api.windowControls.setOpacity(pct / 100);
    });

    el<HTMLInputElement>('settings-opacity').addEventListener('change', async (ev) => {
      const pct = Number((ev.target as HTMLInputElement).value);
      settings = await api.settings.update({ windowOpacity: pct / 100 });
    });

    el<HTMLInputElement>('settings-autolock').addEventListener('change', async (ev) => {
      const val = Math.max(0, Number((ev.target as HTMLInputElement).value) || 0);
      settings = await api.settings.update({ autoLockMinutes: val });
      resetIdleTimer();
    });

    el<HTMLInputElement>('settings-clipboard').addEventListener('change', async (ev) => {
      const val = Math.max(0, Number((ev.target as HTMLInputElement).value) || 0);
      settings = await api.settings.update({ clearClipboardSeconds: val });
    });

    el('btn-lock-vault').addEventListener('click', () => void lockCurrentVault());

    window.addEventListener('keydown', (ev) => {
      resetIdleTimer();
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        if (vaultData) el<HTMLInputElement>('search-input').focus();
      } else if (ev.key === 'Escape') {
        closeItemModal();
        el('category-modal').classList.add('hidden');
        el('settings-modal').classList.add('hidden');
      }
    });

    window.addEventListener('mousemove', resetIdleTimer);
    window.addEventListener('mousedown', resetIdleTimer);
  }

  async function bootstrap(): Promise<void> {
    settings = await api.settings.get();
    systemIsDark = await api.theme.getSystemDark();
    applyThemeAndColors();

    api.theme.onSystemThemeChange((isDark) => {
      systemIsDark = isDark;
      if (settings.themeMode === 'system') {
        applyThemeAndColors();
      }
    });

    bindEvents();
    await refreshVaultFileInfo();
    el<HTMLInputElement>('master-password-input').focus();
  }

  void bootstrap();
})();
