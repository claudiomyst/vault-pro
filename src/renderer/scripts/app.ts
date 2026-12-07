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
  chromeImportPrompted: boolean;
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
      chooseExistingFile: (preferredPath?: string) => Promise<{ path: string; exists: boolean } | null>;
      chooseNewFileLocation: (preferredPath?: string) => Promise<{ path: string; exists: boolean } | null>;
      moveVaultFile: () => Promise<{ path: string; exists: boolean } | null>;
      createVault: (masterPassword: string, targetPath?: string) => Promise<VaultDataModel>;
      unlockVault: (masterPassword: string) => Promise<VaultDataModel>;
      saveVault: (data: VaultDataModel) => Promise<void>;
      changeMasterPassword: (currentPassword: string, newPassword: string) => Promise<void>;
      lockVault: () => Promise<void>;
      exportBackup: () => Promise<string | null>;
      importChromeCsv: () => Promise<{ fileName: string; items: VaultItemModel[]; skippedCount: number } | null>;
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
  let pendingChromeImportItems: VaultItemModel[] | null = null;
  let isSelectMode = false;
  const selectedItemIds = new Set<string>();
  let toastTimer: number | null = null;
  let confirmResolver: ((accepted: boolean) => void) | null = null;

  function showToast(message: string, isError = false): void {
    const banner = el('toast-banner');
    banner.textContent = message;
    banner.classList.toggle('error', isError);
    banner.classList.remove('hidden');

    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
      banner.classList.add('hidden');
      toastTimer = null;
    }, 4200);
  }

  function askConfirm(title: string, message: string, confirmLabel = 'Excluir'): Promise<boolean> {
    if (confirmResolver) {
      confirmResolver(false);
      confirmResolver = null;
    }
    el('confirm-modal-title').textContent = title;
    el('confirm-modal-message').textContent = message;
    el('btn-accept-confirm-modal').textContent = confirmLabel;
    el('confirm-modal').classList.remove('hidden');

    return new Promise((resolve) => {
      confirmResolver = resolve;
    });
  }

  function resolveConfirmModal(accepted: boolean): void {
    el('confirm-modal').classList.add('hidden');
    if (confirmResolver) {
      const resolve = confirmResolver;
      confirmResolver = null;
      resolve(accepted);
    }
  }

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

    const bgBaseVal = (custom.bgBase || defaults.bgBase).toUpperCase();
    const bgSidebarVal = (custom.bgSidebar || defaults.bgSidebar).toUpperCase();
    const accentVal = (custom.accent || defaults.accent).toUpperCase();
    const textVal = (custom.textSecondary || defaults.textSecondary).toUpperCase();

    el<HTMLInputElement>('color-bg-base').value = bgBaseVal;
    el<HTMLInputElement>('color-bg-sidebar').value = bgSidebarVal;
    el<HTMLInputElement>('color-accent').value = accentVal;
    el<HTMLInputElement>('color-text-secondary').value = textVal;

    el<HTMLInputElement>('hex-bg-base').value = bgBaseVal;
    el<HTMLInputElement>('hex-bg-sidebar').value = bgSidebarVal;
    el<HTMLInputElement>('hex-accent').value = accentVal;
    el<HTMLInputElement>('hex-text-secondary').value = textVal;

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
    const unlockPathInput = el<HTMLInputElement>('unlock-vault-path');
    unlockPathInput.value = info.path;
    unlockPathInput.title = info.path;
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

  function evaluatePasswordStrength(password: string): {
    level: number;
    label: string;
    hint: string;
  } {
    if (!password) {
      return {
        level: 0,
        label: 'Digite uma senha',
        hint: 'Use 12+ caracteres, letras, números e símbolos'
      };
    }

    const hasLower = /[a-z]/.test(password);
    const hasUpper = /[A-Z]/.test(password);
    const hasDigit = /\d/.test(password);
    const hasSymbol = /[^a-zA-Z0-9]/.test(password);

    let score = 0;
    if (password.length >= 8) score += 1;
    if (password.length >= 12) score += 1;
    if (hasLower && hasUpper) score += 1;
    if (hasDigit) score += 1;
    if (hasSymbol) score += 1;

    if (password.length < 6 || score <= 1) {
      return {
        level: 1,
        label: 'Muito fraca',
        hint: 'Aumente para pelo menos 8 caracteres'
      };
    }
    if (score === 2) {
      return {
        level: 2,
        label: 'Fraca',
        hint: 'Combine maiúsculas, números e símbolos'
      };
    }
    if (score === 3 || score === 4) {
      return {
        level: 3,
        label: 'Boa',
        hint: password.length < 12 ? 'Com 12+ caracteres fica ainda mais segura' : 'Adicione mais variedade de caracteres'
      };
    }
    return {
      level: 4,
      label: 'Forte',
      hint: 'Excelente proteção para seu cofre'
    };
  }

  function updatePasswordStrengthMeter(): void {
    const meter = el('password-strength-meter');
    const warningEl = el('password-length-warning');
    if (!isCreateMode) {
      meter.classList.add('hidden');
      warningEl.classList.add('hidden');
      return;
    }
    meter.classList.remove('hidden');
    const password = el<HTMLInputElement>('master-password-input').value;
    const { level, label, hint } = evaluatePasswordStrength(password);
    meter.setAttribute('data-level', String(level));
    el('password-strength-label').textContent = label;
    el('password-strength-hint').textContent = hint;
    warningEl.classList.toggle('hidden', password.length === 0 || password.length > 8);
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
    updatePasswordStrengthMeter();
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

  async function deleteCategory(categoryId: string): Promise<void> {
    if (!vaultData) return;
    const cat = vaultData.categories.find((c) => c.id === categoryId);
    if (!cat) return;

    const itemCount = vaultData.items.filter((i) => i.categoryId === categoryId).length;
    const message =
      itemCount > 0
        ? `Deseja excluir a categoria "${cat.name}" e todos os ${itemCount} item(ns) dentro dela? Esta ação não pode ser desfeita.`
        : `Deseja excluir a categoria vazia "${cat.name}"?`;

    const confirmed = await askConfirm('Excluir categoria', message, 'Excluir categoria');
    if (!confirmed) return;

    vaultData.categories = vaultData.categories.filter((c) => c.id !== categoryId);
    vaultData.items = vaultData.items.filter((i) => i.categoryId !== categoryId);

    if (selectedCategoryId === categoryId) {
      selectedCategoryId = 'all';
      el('section-title').textContent = 'Todos os itens';
    }
    selectedItemIds.clear();
    isSelectMode = false;
    await persistVault();
    renderAll();
    if (!el('category-modal').classList.contains('hidden')) {
      renderCategoryManagerList();
    }
    showToast(
      itemCount > 0
        ? `Categoria "${cat.name}" e ${itemCount} item(ns) excluídos.`
        : `Categoria "${cat.name}" excluída.`
    );
  }

  function renderCategoryManagerList(): void {
    if (!vaultData) return;
    const list = el('category-manager-list');
    list.innerHTML = '';

    if (vaultData.categories.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'field-hint';
      empty.textContent = 'Nenhuma categoria cadastrada. Adicione uma acima.';
      list.appendChild(empty);
      return;
    }

    vaultData.categories.forEach((cat, index) => {
      const count = vaultData!.items.filter((i) => i.categoryId === cat.id).length;

      const row = document.createElement('div');
      row.className = 'cat-manager-row';

      const info = document.createElement('div');
      info.className = 'cat-manager-info';

      const nameEl = document.createElement('span');
      nameEl.className = 'cat-manager-name';
      nameEl.textContent = cat.name;

      const countEl = document.createElement('span');
      countEl.className = 'cat-manager-count mono';
      countEl.textContent = `${count} item(ns)`;

      info.append(nameEl, countEl);

      const actions = document.createElement('div');
      actions.className = 'cat-manager-actions';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'icon-action';
      upBtn.title = 'Mover para cima';
      upBtn.textContent = '↑';
      upBtn.disabled = index === 0;
      upBtn.addEventListener('click', () => void moveCategory(index, -1));

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'icon-action';
      downBtn.title = 'Mover para baixo';
      downBtn.textContent = '↓';
      downBtn.disabled = index === vaultData!.categories.length - 1;
      downBtn.addEventListener('click', () => void moveCategory(index, 1));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'icon-action';
      delBtn.style.color = 'var(--danger)';
      delBtn.title = `Excluir categoria "${cat.name}"`;
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', () => void deleteCategory(cat.id));

      actions.append(upBtn, downBtn, delBtn);
      row.append(info, actions);
      list.appendChild(row);
    });
  }

  async function moveCategory(index: number, delta: number): Promise<void> {
    if (!vaultData) return;
    const target = index + delta;
    if (target < 0 || target >= vaultData.categories.length) return;

    const list = vaultData.categories;
    [list[index], list[target]] = [list[target], list[index]];
    await persistVault();
    renderCategories();
    renderCategoryManagerList();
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

  function updateBulkBar(): void {
    const bar = el('bulk-action-bar');
    const toggleBtn = el('btn-toggle-select-mode');
    bar.classList.toggle('hidden', !isSelectMode);
    toggleBtn.textContent = isSelectMode ? 'Concluir' : 'Editar';

    if (isSelectMode) {
      const count = selectedItemIds.size;
      el('bulk-selected-count').textContent = `${count} selecionado(s)`;
      el<HTMLButtonElement>('btn-bulk-delete').disabled = count === 0;

      const delCatBtn = el<HTMLButtonElement>('btn-bulk-delete-category');
      const canDeleteCategory = selectedCategoryId !== 'all';
      delCatBtn.classList.toggle('hidden', !canDeleteCategory);
    }
  }

  function renderItemsList(): void {
    const container = el('items-list');
    container.innerHTML = '';

    const items = getFilteredItems();
    updateBulkBar();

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
      if (!isSelectMode && item.id === selectedItemId) card.classList.add('selected');
      if (isSelectMode && selectedItemIds.has(item.id)) card.classList.add('selected');
      if (item.highlighted) card.classList.add('highlighted');

      if (isSelectMode) {
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.className = 'item-select-check';
        check.checked = selectedItemIds.has(item.id);
        check.tabIndex = -1;
        card.appendChild(check);
      }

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
        if (isSelectMode) {
          if (selectedItemIds.has(item.id)) {
            selectedItemIds.delete(item.id);
          } else {
            selectedItemIds.add(item.id);
          }
          renderItemsList();
          return;
        }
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
    const confirmed = await askConfirm(
      'Excluir item',
      `Deseja excluir "${item.title}" permanentemente?`
    );
    if (!confirmed) return;

    vaultData.items = vaultData.items.filter((i) => i.id !== itemId);
    await persistVault();
    renderAll();
    showToast(`"${item.title}" excluído.`);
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
    const opacityPct = Math.round((settings.windowOpacity ?? 1) * 100);
    el<HTMLInputElement>('settings-opacity').value = String(opacityPct);
    el('opacity-value-label').textContent = `${opacityPct}%`;
    el<HTMLInputElement>('settings-autolock').value = String(settings.autoLockMinutes);
    el<HTMLInputElement>('settings-clipboard').value = String(settings.clearClipboardSeconds);
    applyThemeAndColors();
    el('settings-modal').classList.remove('hidden');
  }

  function openChromeImportModal(isFirstRun: boolean): void {
    pendingChromeImportItems = null;
    el('chrome-import-error').textContent = '';
    el('chrome-link-feedback').textContent = '';
    el('chrome-link-feedback').classList.add('hidden');
    el('chrome-import-preview').classList.add('hidden');
    el('btn-confirm-chrome-import').classList.add('hidden');
    el('btn-select-chrome-csv').classList.remove('hidden');
    el('btn-skip-chrome-import').textContent = isFirstRun ? 'Agora não' : 'Cancelar';
    el('chrome-import-modal').classList.remove('hidden');
  }

  async function closeChromeImportModal(markPrompted: boolean): Promise<void> {
    pendingChromeImportItems = null;
    el('chrome-import-modal').classList.add('hidden');
    if (markPrompted && !settings.chromeImportPrompted) {
      settings = await api.settings.update({ chromeImportPrompted: true });
    }
  }

  function ensureImportedCategory(): VaultCategoryModel {
    if (!vaultData) {
      throw new Error('Cofre não carregado.');
    }
    const existing = vaultData.categories.find(
      (c) => c.id === 'cat-imported' || c.name.trim().toLowerCase() === 'importados'
    );
    if (existing) return existing;

    const created: VaultCategoryModel = {
      id: 'cat-imported',
      name: 'Importados',
      icon: 'folder'
    };
    vaultData.categories.push(created);
    return created;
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

    el<HTMLInputElement>('master-password-input').addEventListener('input', () => {
      updatePasswordStrengthMeter();
    });

    el<HTMLInputElement>('unlock-vault-path').addEventListener('change', async () => {
      const input = el<HTMLInputElement>('unlock-vault-path');
      const typedPath = input.value.trim();
      if (!typedPath) {
        input.value = settings.vaultPath;
        return;
      }
      if (typedPath !== settings.vaultPath) {
        settings = await api.settings.update({ vaultPath: typedPath });
        await refreshVaultFileInfo();
      }
    });

    el('btn-choose-vault').addEventListener('click', async () => {
      const currentPath = el<HTMLInputElement>('unlock-vault-path').value.trim();
      const updated = isCreateMode
        ? await api.vault.chooseNewFileLocation(currentPath)
        : await api.vault.chooseExistingFile(currentPath);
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

      if (isCreateMode && password.length < 6) {
        errorEl.textContent = 'A senha mestre deve ter pelo menos 6 caracteres.';
        return;
      }

      if (isCreateMode && password !== confirm) {
        errorEl.textContent = 'As senhas digitadas não coincidem.';
        return;
      }

      const typedPath = el<HTMLInputElement>('unlock-vault-path').value.trim();
      if (typedPath && typedPath !== settings.vaultPath) {
        settings = await api.settings.update({ vaultPath: typedPath });
      }

      const submitBtn = el<HTMLButtonElement>('btn-unlock-submit');
      submitBtn.disabled = true;
      try {
        vaultData = isCreateMode
          ? await api.vault.createVault(password, typedPath || undefined)
          : await api.vault.unlockVault(password);

        el('unlock-view').classList.add('hidden');
        el('app-shell').classList.remove('hidden');
        renderAll();
        resetIdleTimer();

        if (!settings.chromeImportPrompted && (isCreateMode || vaultData.items.length === 0)) {
          openChromeImportModal(true);
        }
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
      renderCategoryManagerList();
      el('category-modal').classList.remove('hidden');
      el<HTMLInputElement>('category-name-input').focus();
    });
    el('btn-close-category-modal').addEventListener('click', () => el('category-modal').classList.add('hidden'));
    el('btn-cancel-category-modal').addEventListener('click', () => el('category-modal').classList.add('hidden'));

    el('category-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!vaultData) return;
      const errorEl = el('category-form-error');
      errorEl.textContent = '';

      const input = el<HTMLInputElement>('category-name-input');
      const name = input.value.trim();
      if (!name) {
        errorEl.textContent = 'Informe um nome para a categoria.';
        return;
      }
      if (vaultData.categories.some((c) => c.name.trim().toLowerCase() === name.toLowerCase())) {
        errorEl.textContent = 'Já existe uma categoria com esse nome.';
        return;
      }

      const newCat: VaultCategoryModel = { id: generateId('cat'), name, icon: 'folder' };
      vaultData.categories.push(newCat);
      input.value = '';
      await persistVault();
      renderCategories();
      renderCategoryManagerList();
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

    const colorBindings: Array<[string, string, keyof AppSettingsModel['customColors']]> = [
      ['color-bg-base', 'hex-bg-base', 'bgBase'],
      ['color-bg-sidebar', 'hex-bg-sidebar', 'bgSidebar'],
      ['color-accent', 'hex-accent', 'accent'],
      ['color-text-secondary', 'hex-text-secondary', 'textSecondary']
    ];

    for (const [pickerId, hexId, key] of colorBindings) {
      el<HTMLInputElement>(pickerId).addEventListener('input', async (ev) => {
        const val = (ev.target as HTMLInputElement).value.toUpperCase();
        settings = await api.settings.update({
          customColors: { ...settings.customColors, [key]: val }
        });
        applyThemeAndColors();
      });

      const hexInput = el<HTMLInputElement>(hexId);
      hexInput.addEventListener('input', async (ev) => {
        let raw = (ev.target as HTMLInputElement).value.trim();
        if (raw && !raw.startsWith('#')) {
          raw = `#${raw}`;
        }
        if (/^#[0-9a-fA-F]{6}$/.test(raw)) {
          const normalized = raw.toUpperCase();
          settings = await api.settings.update({
            customColors: { ...settings.customColors, [key]: normalized }
          });
          applyThemeAndColors();
        }
      });

      hexInput.addEventListener('blur', () => {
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
          showToast('Arquivo do cofre movido com sucesso.');
        }
      } catch (err) {
        showToast(extractUserErrorMessage(err, 'Não foi possível mover o arquivo do cofre.'), true);
      }
    });

    el('btn-settings-export-backup').addEventListener('click', async () => {
      try {
        const exported = await api.vault.exportBackup();
        if (exported) {
          showToast(`Backup salvo em ${exported}`);
        }
      } catch (err) {
        showToast(extractUserErrorMessage(err, 'Não foi possível exportar o backup do cofre.'), true);
      }
    });

    el('btn-settings-import-chrome').addEventListener('click', () => {
      el('settings-modal').classList.add('hidden');
      openChromeImportModal(false);
    });

    el('btn-copy-chrome-url').addEventListener('click', async () => {
      const targetUrl = 'chrome://password-manager/settings';
      const feedbackEl = el('chrome-link-feedback');
      try {
        await api.clipboard.copyText(targetUrl, 0);
        feedbackEl.classList.remove('hidden');
        feedbackEl.textContent = 'Link copiado! Cole na barra de endereços do Chrome e pressione Enter.';
        const copyBtn = el('btn-copy-chrome-url');
        copyBtn.textContent = 'Copiado!';
        window.setTimeout(() => {
          copyBtn.textContent = 'Copiar link';
        }, 2000);
      } catch {
        feedbackEl.classList.remove('hidden');
        feedbackEl.textContent = 'Não foi possível copiar automaticamente. Selecione e copie o endereço acima.';
      }
    });

    el('btn-select-chrome-csv').addEventListener('click', async () => {
      const errorEl = el('chrome-import-error');
      errorEl.textContent = '';
      try {
        const result = await api.vault.importChromeCsv();
        if (!result) return;

        pendingChromeImportItems = result.items;
        el('chrome-import-summary').textContent = `${result.items.length} senha(s) pronta(s) para importar de "${result.fileName}".`;
        el('chrome-import-sub').textContent =
          result.skippedCount > 0
            ? `${result.skippedCount} linha(s) sem usuário/senha foram ignoradas. Os itens serão salvos na categoria Importados.`
            : 'Os itens serão salvos na categoria Importados.';
        el('chrome-import-preview').classList.remove('hidden');

        const confirmBtn = el<HTMLButtonElement>('btn-confirm-chrome-import');
        confirmBtn.textContent = `Importar ${result.items.length} senha(s)`;
        confirmBtn.classList.remove('hidden');
      } catch (err) {
        pendingChromeImportItems = null;
        el('chrome-import-preview').classList.add('hidden');
        el('btn-confirm-chrome-import').classList.add('hidden');
        errorEl.textContent = extractUserErrorMessage(err, 'Não foi possível ler o arquivo CSV.');
      }
    });

    el('btn-confirm-chrome-import').addEventListener('click', async () => {
      if (!vaultData || !pendingChromeImportItems || pendingChromeImportItems.length === 0) return;

      const confirmBtn = el<HTMLButtonElement>('btn-confirm-chrome-import');
      confirmBtn.disabled = true;
      try {
        const importedCat = ensureImportedCategory();
        const itemsToImport = pendingChromeImportItems.map((item) => ({
          ...item,
          categoryId: importedCat.id
        }));

        vaultData.items.push(...itemsToImport);
        await persistVault();

        selectedCategoryId = importedCat.id;
        selectedItemId = itemsToImport[0]?.id || null;
        renderAll();
        await closeChromeImportModal(true);
        showToast(`${itemsToImport.length} senha(s) importada(s) para "${importedCat.name}".`);
      } catch (err) {
        el('chrome-import-error').textContent = extractUserErrorMessage(err, 'Erro ao salvar itens importados.');
      } finally {
        confirmBtn.disabled = false;
      }
    });

    el('btn-close-chrome-import-modal').addEventListener('click', () => {
      void closeChromeImportModal(true);
    });
    el('btn-skip-chrome-import').addEventListener('click', () => {
      void closeChromeImportModal(true);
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

    el('btn-toggle-select-mode').addEventListener('click', () => {
      isSelectMode = !isSelectMode;
      selectedItemIds.clear();
      renderItemsList();
    });

    el('btn-bulk-cancel').addEventListener('click', () => {
      isSelectMode = false;
      selectedItemIds.clear();
      renderItemsList();
    });

    el('btn-bulk-select-all').addEventListener('click', () => {
      for (const item of getFilteredItems()) {
        selectedItemIds.add(item.id);
      }
      renderItemsList();
    });

    el('btn-bulk-clear').addEventListener('click', () => {
      selectedItemIds.clear();
      renderItemsList();
    });

    el('btn-bulk-delete-category').addEventListener('click', () => {
      if (selectedCategoryId !== 'all') {
        void deleteCategory(selectedCategoryId);
      }
    });

    el('btn-bulk-delete').addEventListener('click', async () => {
      if (!vaultData || selectedItemIds.size === 0) return;
      const count = selectedItemIds.size;
      const confirmed = await askConfirm(
        'Excluir itens selecionados',
        `Deseja excluir permanentemente ${count} item(ns) selecionado(s)? Esta ação não pode ser desfeita.`
      );
      if (!confirmed) return;

      vaultData.items = vaultData.items.filter((item) => !selectedItemIds.has(item.id));
      selectedItemIds.clear();
      isSelectMode = false;
      await persistVault();
      renderAll();
      showToast(`${count} item(ns) excluído(s).`);
    });

    el('btn-close-confirm-modal').addEventListener('click', () => resolveConfirmModal(false));
    el('btn-cancel-confirm-modal').addEventListener('click', () => resolveConfirmModal(false));
    el('btn-accept-confirm-modal').addEventListener('click', () => resolveConfirmModal(true));

    window.addEventListener('keydown', (ev) => {
      resetIdleTimer();
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        if (vaultData) {
          const searchInput = el<HTMLInputElement>('search-input');
          searchInput.focus();
          searchInput.select();
        }
      } else if (ev.key === 'Escape') {
        resolveConfirmModal(false);
        closeItemModal();
        el('category-modal').classList.add('hidden');
        el('settings-modal').classList.add('hidden');
        void closeChromeImportModal(true);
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
