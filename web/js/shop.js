(function () {
  const API_BASE =
    window.CONQUER_STREAM_API ||
    (location.hostname === 'localhost' || location.hostname === '127.0.0.1'
      ? 'http://localhost:3000'
      : 'https://stream.oblivionco.com.br');

  const STORAGE_TOKEN = 'oblivion_shop_token';
  const STORAGE_CART = 'oblivion_shop_cart';

  const state = {
    token: localStorage.getItem(STORAGE_TOKEN) || '',
    profile: null,
    products: [],
    asaasConfigured: false,
    asaasEnv: 'sandbox',
    category: 'all',
    search: '',
    sort: 'featured',
    cart: loadCart(),
    paymentMethod: 'PIX',
    activeOrderId: null,
    pollTimer: null,
  };

  function loadCart() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_CART) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  }

  function saveCart() {
    localStorage.setItem(STORAGE_CART, JSON.stringify(state.cart));
    renderCartBadge();
  }

  function formatBRL(val) {
    return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function statusLabelPt(status) {
    switch (status) {
      case 'PENDING': return 'Aguardando Pagamento';
      case 'PAID': return 'Pago • Entregando no Jogo';
      case 'DELIVERED': return 'Entregue no Personagem!';
      case 'CANCELLED': return 'Cancelado';
      case 'EXPIRED': return 'Expirado';
      default: return status || '—';
    }
  }

  function renderCartBadge() {
    const count = state.cart.reduce((sum, i) => sum + Number(i.qty || 1), 0);
    const el = document.getElementById('cartBadgeCount');
    if (el) el.textContent = String(count);
  }

  function addToCart(sku, openCheckoutAfter = false) {
    const prod = state.products.find((p) => p.sku === sku);
    if (!prod) return;
    const existing = state.cart.find((c) => c.sku === sku);
    if (existing) {
      existing.qty = Math.min(20, Number(existing.qty) + 1);
    } else {
      state.cart.push({ sku, qty: 1 });
    }
    saveCart();
    if (openCheckoutAfter) {
      openCartModal();
    } else {
      showToast(`"${prod.name}" adicionado ao carrinho!`);
    }
  }

  function showToast(msg) {
    let t = document.getElementById('shopToast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'shopToast';
      t.style.cssText =
        'position:fixed;bottom:22px;right:22px;z-index:200;background:#14221a;border:1px solid #22c55e;color:#bbf7d0;padding:11px 16px;border-radius:12px;font-weight:700;font-size:0.86rem;box-shadow:0 10px 28px rgba(0,0,0,0.45);transition:opacity 0.25s;';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.style.opacity = '1';
    clearTimeout(t._timer);
    t._timer = setTimeout(() => {
      t.style.opacity = '0';
    }, 2600);
  }

  async function apiFetch(path, opts = {}) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    if (state.token) {
      headers.Authorization = `Bearer ${state.token}`;
    }
    const res = await fetch(`${API_BASE}${path}`, Object.assign({}, opts, { headers }));
    const data = await res.json().catch(() => ({ ok: false, message: 'Resposta invalida do servidor.' }));
    if (res.status === 401 && state.token) {
      state.token = '';
      state.profile = null;
      localStorage.removeItem(STORAGE_TOKEN);
      renderAccountBox();
    }
    return { status: res.status, data };
  }

  async function loadProducts() {
    const grid = document.getElementById('productsGrid');
    const { data } = await apiFetch('/api/shop/products');
    if (!data || !data.ok) {
      grid.innerHTML = `<div class="notice-banner">Nao foi possivel carregar os produtos agora: ${escapeHtml(data && data.message)}</div>`;
      return;
    }
    state.products = data.products || [];
    state.asaasConfigured = Boolean(data.asaasConfigured);
    state.asaasEnv = data.asaasEnv || 'sandbox';

    const envNotice = document.getElementById('asaasNotice');
    if (envNotice) {
      if (!state.asaasConfigured) {
        envNotice.style.display = 'block';
        envNotice.innerHTML =
          '⚙️ <strong>Modo Vitrine:</strong> A chave da API do Asaas ainda esta sendo configurada pelo administrador. Voce ja pode navegar pelos itens e fazer login com sua conta do jogo.';
      } else if (state.asaasEnv !== 'production') {
        envNotice.style.display = 'block';
        envNotice.innerHTML = '🧪 <strong>Ambiente Sandbox Asaas:</strong> Pagamentos de teste ativos para validacao da entrega automatica.';
      } else {
        envNotice.style.display = 'none';
      }
    }

    updateCategoryCounts();
    renderMainArea();
  }

  function updateCategoryCounts() {
    const counts = {
      all: state.products.length,
      cps: state.products.filter((p) => p.category === 'cps').length,
      vip: state.products.filter((p) => p.category === 'vip').length,
      forja: state.products.filter((p) => p.category === 'forja').length,
      visual: state.products.filter((p) => p.category === 'visual').length,
    };
    Object.keys(counts).forEach((k) => {
      const el = document.getElementById(`cnt-${k}`);
      if (el) el.textContent = String(counts[k]);
    });
  }

  async function loadProfile() {
    if (!state.token) {
      state.profile = null;
      renderAccountBox();
      return;
    }
    const { data } = await apiFetch('/api/shop/me');
    if (data && data.ok) {
      state.profile = data;
    } else {
      state.profile = null;
    }
    renderAccountBox();
    if (state.category === 'orders') {
      renderMainArea();
    }
  }

  function renderAccountBox() {
    const box = document.getElementById('accountBox');
    if (!box) return;

    if (!state.profile) {
      box.innerHTML = `
        <h3>🔑 Entrar com sua Conta do Jogo</h3>
        <form id="shopLoginForm">
          <div class="login-inline">
            <input id="shopUser" type="text" placeholder="Usuario do jogo" required autocomplete="username" />
            <input id="shopPass" type="password" placeholder="Senha" required autocomplete="current-password" />
          </div>
          <div class="login-inline-actions">
            <a href="index.html#cadastro" style="font-size:0.8rem;color:var(--gold);text-decoration:none;">Criar conta gratis →</a>
            <button type="submit" class="btn-buy" style="padding:8px 16px;">Entrar</button>
          </div>
          <div id="shopLoginMsg" style="font-size:0.8rem;margin-top:8px;color:#f87171;"></div>
        </form>
      `;
      const form = document.getElementById('shopLoginForm');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const msg = document.getElementById('shopLoginMsg');
        msg.style.color = '#f5b942';
        msg.textContent = 'Autenticando no banco SQL...';
        const username = document.getElementById('shopUser').value.trim();
        const password = document.getElementById('shopPass').value;
        const { data } = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        });
        if (data && data.ok && data.token) {
          state.token = data.token;
          localStorage.setItem(STORAGE_TOKEN, data.token);
          await loadProfile();
          showToast(`Bem-vindo, ${username}!`);
        } else {
          msg.style.color = '#f87171';
          msg.textContent = (data && data.message) || 'Usuario ou senha incorretos.';
        }
      });
      return;
    }

    const ch = state.profile.character;
    box.innerHTML = `
      <h3>
        <span>⚔️ ${escapeHtml(ch ? ch.Name : state.profile.username)}</span>
        <button id="shopLogoutBtn" type="button" style="background:none;border:none;color:var(--muted);cursor:pointer;font-size:0.78rem;">Sair</button>
      </h3>
      ${
        ch
          ? `<div class="char-summary">
              <div class="char-stat"><small>CPs Atuais</small><strong>${Number(ch.ConquerPoints || 0).toLocaleString('pt-BR')}</strong></div>
              <div class="char-stat"><small>Nivel / RB</small><strong>${ch.Level} / ${ch.Reborn}RB</strong></div>
              <div class="char-stat"><small>VIP</small><strong>VIP ${ch.VIPLevel || 0}</strong></div>
            </div>
            <div style="font-size:0.78rem;color:var(--muted);display:flex;justify-content:space-between;align-items:center;">
              <span>Entrega automatica para: <strong style="color:#4ade80;">${escapeHtml(ch.Name)}</strong></span>
              <button id="btnViewOrders" type="button" style="background:none;border:none;color:var(--gold);cursor:pointer;font-weight:700;font-size:0.78rem;">Meus Pedidos →</button>
            </div>`
          : `<div class="notice-banner" style="margin:8px 0 0;padding:8px 10px;font-size:0.78rem;">
              Voce logou na conta <strong>${escapeHtml(state.profile.username)}</strong>, mas ainda nao criou um personagem dentro do jogo. Entre no jogo primeiro para receber compras!
            </div>`
      }
    `;
    document.getElementById('shopLogoutBtn').addEventListener('click', () => {
      state.token = '';
      state.profile = null;
      localStorage.removeItem(STORAGE_TOKEN);
      renderAccountBox();
      if (state.category === 'orders') {
        state.category = 'all';
        renderMainArea();
      }
    });
    const btnOrders = document.getElementById('btnViewOrders');
    if (btnOrders) {
      btnOrders.addEventListener('click', () => selectCategory('orders'));
    }
  }

  function selectCategory(cat) {
    state.category = cat;
    document.querySelectorAll('.cat-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.cat === cat);
    });
    renderMainArea();
  }

  function renderMainArea() {
    const toolbar = document.getElementById('shopToolbar');
    const grid = document.getElementById('productsGrid');
    const ordersView = document.getElementById('ordersView');

    if (state.category === 'orders') {
      toolbar.style.display = 'none';
      grid.style.display = 'none';
      ordersView.style.display = 'block';
      renderOrdersView(ordersView);
      return;
    }

    toolbar.style.display = 'flex';
    grid.style.display = 'grid';
    ordersView.style.display = 'none';

    let list = state.products.slice();
    if (state.category !== 'all') {
      list = list.filter((p) => p.category === state.category);
    }
    if (state.search.trim()) {
      const q = state.search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          String(p.name).toLowerCase().includes(q) ||
          String(p.subtitle || '').toLowerCase().includes(q) ||
          String(p.description || '').toLowerCase().includes(q)
      );
    }
    if (state.sort === 'price_asc') {
      list.sort((a, b) => Number(a.price_brl) - Number(b.price_brl));
    } else if (state.sort === 'price_desc') {
      list.sort((a, b) => Number(b.price_brl) - Number(a.price_brl));
    }

    if (list.length === 0) {
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:var(--muted);padding:40px;">Nenhum item encontrado com esse filtro.</div>';
      return;
    }

    grid.innerHTML = list
      .map((p) => {
        const badgeHtml = p.badge ? `<span class="product-badge">${escapeHtml(p.badge)}</span>` : '';
        const oldHtml = p.old_price_brl ? `<span class="price-old">${formatBRL(p.old_price_brl)}</span>` : '';
        return `
          <article class="product-card">
            ${badgeHtml}
            <div>
              <div class="product-icon-wrap">${escapeHtml(p.icon || '💎')}</div>
              <div class="product-name">${escapeHtml(p.name)}</div>
              <div class="product-sub">${escapeHtml(p.subtitle || '')}</div>
              <p class="product-desc">${escapeHtml(p.description || '')}</p>
            </div>
            <div>
              <div class="product-price-row">
                <span class="price-now">${formatBRL(p.price_brl)}</span>
                ${oldHtml}
              </div>
              <div class="product-actions">
                <button class="btn-buy" data-buy="${escapeHtml(p.sku)}">⚡ Comprar Agora</button>
                <button class="btn-cart-add" data-add="${escapeHtml(p.sku)}" title="Adicionar ao carrinho">+ 🛒</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-buy]').forEach((btn) => {
      btn.addEventListener('click', () => addToCart(btn.dataset.buy, true));
    });
    grid.querySelectorAll('[data-add]').forEach((btn) => {
      btn.addEventListener('click', () => addToCart(btn.dataset.add, false));
    });
  }

  function renderOrdersView(container) {
    if (!state.profile) {
      container.innerHTML = `
        <div class="orders-panel">
          <h3>📦 Meus Pedidos e Entregas</h3>
          <p style="color:var(--muted);margin-top:8px;">Faca login com sua conta do jogo no painel acima para acompanhar seus pedidos e entregas automaticas.</p>
        </div>
      `;
      return;
    }
    const orders = state.profile.orders || [];
    if (orders.length === 0) {
      container.innerHTML = `
        <div class="orders-panel">
          <h3>📦 Meus Pedidos e Entregas</h3>
          <p style="color:var(--muted);margin-top:8px;">Voce ainda nao realizou nenhuma compra na loja. Escolha um pacote de CPs ou item para comecar!</p>
        </div>
      `;
      return;
    }
    container.innerHTML = `
      <div class="orders-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <h3>📦 Meus Pedidos (${orders.length})</h3>
          <button id="refreshOrdersBtn" class="btn-cart-add" type="button">🔄 Atualizar Status</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Personagem</th>
                <th>Itens</th>
                <th>Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${orders
                .map((o) => {
                  const dt = new Date(o.created_at).toLocaleString('pt-BR');
                  const summary = (o.items || []).map((i) => `${i.qty}x ${i.name}`).join(', ');
                  return `<tr>
                    <td style="font-size:0.8rem;">${escapeHtml(dt)}</td>
                    <td><strong>${escapeHtml(o.char_name)}</strong></td>
                    <td style="font-size:0.82rem;">${escapeHtml(summary)}</td>
                    <td><strong style="color:#4ade80;">${formatBRL(o.total_brl)}</strong></td>
                    <td><span class="status-pill-order status-${escapeHtml(o.status)}">${escapeHtml(statusLabelPt(o.status))}</span></td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    document.getElementById('refreshOrdersBtn').addEventListener('click', loadProfile);
  }

  // Modal de Carrinho + Checkout Asaas
  function openCartModal() {
    clearInterval(state.pollTimer);
    state.activeOrderId = null;
    document.getElementById('cartModal').classList.add('open');
    renderCartModalBody();
  }

  function closeCartModal() {
    clearInterval(state.pollTimer);
    document.getElementById('cartModal').classList.remove('open');
  }

  function renderCartModalBody() {
    const body = document.getElementById('cartModalBody');
    const resolved = state.cart
      .map((c) => {
        const p = state.products.find((x) => x.sku === c.sku);
        return p ? { ...p, qty: Number(c.qty || 1) } : null;
      })
      .filter(Boolean);

    if (resolved.length === 0) {
      body.innerHTML = '<p style="color:var(--muted);text-align:center;padding:24px 0;">Seu carrinho esta vazio. Adicione CPs, VIP ou itens da loja!</p>';
      return;
    }

    const total = resolved.reduce((sum, i) => sum + Number(i.price_brl) * i.qty, 0);
    const ch = state.profile && state.profile.character;

    body.innerHTML = `
      <div>
        ${resolved
          .map(
            (i) => `
          <div class="cart-item-row">
            <div>
              <div style="font-weight:700;font-size:0.9rem;">${escapeHtml(i.icon)} ${escapeHtml(i.name)}</div>
              <div style="font-size:0.78rem;color:var(--muted);">${formatBRL(i.price_brl)} cada</div>
            </div>
            <div class="qty-ctrl">
              <button type="button" data-dec="${escapeHtml(i.sku)}">-</button>
              <strong style="min-width:22px;text-align:center;">${i.qty}</strong>
              <button type="button" data-inc="${escapeHtml(i.sku)}">+</button>
            </div>
          </div>`
          )
          .join('')}
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;margin:14px 0;font-size:1.1rem;">
        <span>Total do Pedido:</span>
        <strong style="color:#4ade80;font-size:1.3rem;">${formatBRL(total)}</strong>
      </div>

      ${
        !state.profile
          ? `<div class="notice-banner">🔑 Faca login com sua <strong>conta do jogo</strong> no topo da pagina antes de finalizar a compra para vincular a entrega ao seu personagem.</div>`
          : !ch
          ? `<div class="notice-banner">⚠️ Sua conta ainda nao tem personagem criado. Entre no jogo, crie seu personagem e volte aqui para finalizar.</div>`
          : `
            <div style="background:#0a0e19;border:1px solid rgba(74,222,128,0.3);border-radius:10px;padding:10px 12px;font-size:0.84rem;margin-bottom:12px;">
              🎯 Entrega automatica no personagem: <strong style="color:#4ade80;">${escapeHtml(ch.Name)}</strong> (Servidor Oblivion)
            </div>

            <div style="font-size:0.82rem;color:var(--muted);font-weight:700;">Forma de Pagamento (Asaas):</div>
            <div class="pay-methods">
              <button type="button" class="pay-method-btn ${state.paymentMethod === 'PIX' ? 'active' : ''}" data-pay="PIX">⚡ PIX<br><small style="font-weight:400;color:var(--muted);">Instantaneo</small></button>
              <button type="button" class="pay-method-btn ${state.paymentMethod === 'CREDIT_CARD' ? 'active' : ''}" data-pay="CREDIT_CARD">💳 Cartao<br><small style="font-weight:400;color:var(--muted);">Link Seguro</small></button>
              <button type="button" class="pay-method-btn ${state.paymentMethod === 'BOLETO' ? 'active' : ''}" data-pay="BOLETO">🧾 Boleto<br><small style="font-weight:400;color:var(--muted);">1-2 dias uteis</small></button>
            </div>

            <form id="checkoutForm">
              <div class="checkout-field">
                <label for="custName">Nome Completo (titular do pagamento)</label>
                <input id="custName" type="text" required placeholder="Seu nome completo" />
              </div>
              <div class="checkout-field">
                <label for="custCpf">CPF ou CNPJ (exigido pelo Banco Central / Asaas)</label>
                <input id="custCpf" type="text" required placeholder="000.000.000-00" maxlength="18" />
              </div>
              <div class="checkout-field">
                <label for="custEmail">E-mail para comprovante</label>
                <input id="custEmail" type="email" required value="${escapeHtml(state.profile.email || '')}" placeholder="seuemail@exemplo.com" />
              </div>
              <div id="checkoutErr" style="color:#f87171;font-size:0.82rem;margin-bottom:10px;"></div>
              <button id="btnSubmitCheckout" type="submit" class="btn-buy" style="width:100%;padding:12px;font-size:0.95rem;">
                🔒 Finalizar Pedido (${formatBRL(total)})
              </button>
            </form>
          `
      }
    `;

    body.querySelectorAll('[data-inc]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = state.cart.find((c) => c.sku === b.dataset.inc);
        if (item) item.qty = Math.min(20, item.qty + 1);
        saveCart();
        renderCartModalBody();
      });
    });
    body.querySelectorAll('[data-dec]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = state.cart.findIndex((c) => c.sku === b.dataset.dec);
        if (idx >= 0) {
          state.cart[idx].qty -= 1;
          if (state.cart[idx].qty <= 0) state.cart.splice(idx, 1);
        }
        saveCart();
        renderCartModalBody();
      });
    });
    body.querySelectorAll('[data-pay]').forEach((b) => {
      b.addEventListener('click', () => {
        state.paymentMethod = b.dataset.pay;
        renderCartModalBody();
      });
    });

    const form = document.getElementById('checkoutForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = document.getElementById('checkoutErr');
        const btn = document.getElementById('btnSubmitCheckout');
        errEl.textContent = '';
        btn.disabled = true;
        btn.textContent = 'Gerando cobranca segura no Asaas...';

        const payload = {
          items: state.cart,
          paymentMethod: state.paymentMethod,
          customerName: document.getElementById('custName').value.trim(),
          customerCpf: document.getElementById('custCpf').value.trim(),
          customerEmail: document.getElementById('custEmail').value.trim(),
        };

        const { data } = await apiFetch('/api/shop/checkout', {
          method: 'POST',
          body: JSON.stringify(payload),
        });

        if (!data || !data.ok) {
          btn.disabled = false;
          btn.textContent = `🔒 Finalizar Pedido (${formatBRL(total)})`;
          errEl.textContent = (data && data.message) || 'Nao foi possivel gerar a cobranca.';
          return;
        }

        // Limpa carrinho e exibe tela de pagamento ao vivo
        state.cart = [];
        saveCart();
        renderPaymentScreen(data);
      });
    }
  }

  function renderPaymentScreen(orderData) {
    const body = document.getElementById('cartModalBody');
    state.activeOrderId = orderData.orderId;

    const pixHtml =
      orderData.paymentMethod === 'PIX' && orderData.pixQrCode
        ? `
          <div class="pix-box">
            <div style="font-weight:800;color:#4ade80;font-size:1rem;">⚡ Escaneie o QR Code PIX no app do seu banco</div>
            <img src="data:image/png;base64,${orderData.pixQrCode}" alt="QR Code PIX Asaas" />
            <div style="font-size:0.78rem;color:var(--muted);">Ou copie o codigo PIX Copia e Cola:</div>
            <div class="pix-code" id="pixCopyCode">${escapeHtml(orderData.pixCopyPaste || '')}</div>
            <button id="btnCopyPix" type="button" class="btn-buy" style="width:100%;">📋 Copiar Codigo PIX</button>
          </div>
        `
        : `
          <div class="pix-box">
            <div style="font-weight:800;color:var(--gold);font-size:1rem;margin-bottom:10px;">
              ${orderData.paymentMethod === 'CREDIT_CARD' ? '💳 Fatura de Cartao de Credito Gerada' : '🧾 Boleto Bancario Gerado'}
            </div>
            <p style="font-size:0.84rem;color:var(--muted);margin-bottom:14px;">
              Clique no botao abaixo para abrir o ambiente seguro do Asaas e concluir seu pagamento.
            </p>
            <a href="${escapeHtml(orderData.invoiceUrl || orderData.bankSlipUrl || '#')}" target="_blank" rel="noopener" class="btn-buy" style="display:inline-block;text-decoration:none;padding:12px 22px;">
              🔗 Abrir Pagamento Seguro Asaas
            </a>
          </div>
        `;

    body.innerHTML = `
      <div style="margin-bottom:12px;font-size:0.88rem;">
        Pedido <code>${escapeHtml(orderData.orderId.slice(0, 8))}</code> • Personagem: <strong style="color:#4ade80;">${escapeHtml(orderData.charName)}</strong> • Total: <strong>${formatBRL(orderData.totalBrl)}</strong>
      </div>
      ${pixHtml}
      <div id="liveOrderStatus" style="margin-top:14px;text-align:center;font-size:0.88rem;color:#f5b942;">
        ⏳ Aguardando confirmacao do pagamento... Assim que confirmar, os itens serao entregues automaticamente no jogo!
      </div>
    `;

    const copyBtn = document.getElementById('btnCopyPix');
    if (copyBtn && orderData.pixCopyPaste) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(orderData.pixCopyPaste);
          copyBtn.textContent = '✅ Codigo PIX Copiado!';
          setTimeout(() => (copyBtn.textContent = '📋 Copiar Codigo PIX'), 2500);
        } catch (_) {}
      });
    }

    // Polling automatico de confirmacao + entrega
    clearInterval(state.pollTimer);
    state.pollTimer = setInterval(async () => {
      if (!state.activeOrderId) return;
      const { data } = await apiFetch(`/api/shop/orders/${encodeURIComponent(state.activeOrderId)}`);
      if (!data || !data.ok || !data.order) return;
      const stEl = document.getElementById('liveOrderStatus');
      if (!stEl) return;

      if (data.order.status === 'PAID') {
        stEl.style.color = '#38bdf8';
        stEl.innerHTML = '✅ <strong>Pagamento confirmado!</strong> Enviando seus itens automaticamente para o seu personagem no servidor...';
      } else if (data.order.status === 'DELIVERED') {
        clearInterval(state.pollTimer);
        stEl.style.color = '#4ade80';
        stEl.innerHTML = '🎉 <strong>PAGAMENTO CONFIRMADO E ITENS ENTREGUES NO JOGO!</strong> Confira seus CPs / mochila no Oblivion-CO.';
        loadProfile();
      }
    }, 5000);
  }

  // Inicializacao
  document.addEventListener('DOMContentLoaded', () => {
    renderCartBadge();
    document.querySelectorAll('.cat-btn').forEach((btn) => {
      btn.addEventListener('click', () => selectCategory(btn.dataset.cat));
    });
    const searchEl = document.getElementById('shopSearch');
    if (searchEl) {
      searchEl.addEventListener('input', (e) => {
        state.search = e.target.value;
        renderMainArea();
      });
    }
    const sortEl = document.getElementById('shopSort');
    if (sortEl) {
      sortEl.addEventListener('change', (e) => {
        state.sort = e.target.value;
        renderMainArea();
      });
    }
    const openBtn = document.getElementById('openCartBtn');
    if (openBtn) openBtn.addEventListener('click', openCartModal);
    const closeBtn = document.getElementById('closeCartBtn');
    if (closeBtn) closeBtn.addEventListener('click', closeCartModal);
    const backdrop = document.getElementById('cartModal');
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeCartModal();
      });
    }

    loadProducts();
    loadProfile();
  });
})();
