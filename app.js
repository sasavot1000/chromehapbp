(() => {
  'use strict';

  const STORAGE_KEY = 'unit17-the-empty-line-demo-v1';
  const app = document.getElementById('app');
  const DEFAULT_STATE = {
    stage: 'market',
    screen: 'home',
    purchased: false,
    discInspected: false,
    caseStarted: false,
    seenDocuments: [],
    pinnedDocuments: [],
    autoNotes: [],
    manualNotes: '',
    puzzles: { balance: false, destination: false, signature: false },
    hints: {},
    answers: {},
    feedback: {},
    destinationCardUnlocked: false,
    signatureMailUnlocked: false,
    boardSolved: false,
    ending: null,
    soundEnabled: false,
    marketQuery: '',
    returnScreen: 'home',
    pendingPrivateSale: false,
    listed: false,
    listingPhoto: false,
    buyerMessage: false,
    buyerReply: '',
    soldOriginal: false,
    offerDeclined: false
  };

  const NAV_ITEMS = [
    { key: 'home', label: 'Overview', icon: '▦', group: 'ARCHIVE' },
    { key: 'incoming', label: 'Incoming Records', icon: '↙', group: 'ARCHIVE' },
    { key: 'outgoing', label: 'Outgoing Records', icon: '↗', group: 'ARCHIVE' },
    { key: 'registry', label: 'Material Registry', icon: '▤', group: 'ARCHIVE' },
    { key: 'personnel', label: 'Personnel', icon: '♙', group: 'ARCHIVE' },
    { key: 'correspondence', label: 'Local Correspondence', icon: '✉', group: 'ARCHIVE' },
    { key: 'history', label: 'Correction History', icon: '↶', group: 'ARCHIVE' },
    { key: 'tasks', label: 'Archived Tasks', icon: '□', group: 'ARCHIVE' },
    { key: 'puzzles', label: 'Reconciliation Desk', icon: '⌕', group: 'REVIEW' },
    { key: 'board', label: 'Investigation Board', icon: '⊞', group: 'REVIEW' },
    { key: 'notes', label: 'Notes', icon: '✎', group: 'REVIEW' }
  ];

  const DOCS = {
    dispatch: { title: 'DISPATCH REGISTER', date: '19 NOV 2008', record: 'IN/17/08/4419', source: 'Incoming Records', kind: 'register' },
    returned: { title: 'RETURN RECEIPT', date: '20 NOV 2008', record: 'RET/17/08/0982', source: 'Incoming Records', kind: 'receipt' },
    summary: { title: 'FINAL SUMMARY', date: '21 NOV 2008', record: 'OUT/17/08/4720', source: 'Outgoing Records', kind: 'summary' },
    roster: { title: 'PERSONNEL ROSTER', date: '18 NOV 2008', record: 'PER/17/08/0116', source: 'Personnel', kind: 'roster' },
    destination: { title: 'DESTINATION INDEX', date: '05 NOV 2008', record: 'DST/17/08/2205', source: 'Material Registry', kind: 'destination' },
    receiving: { title: 'RECEIVING FORM', date: '20 NOV 2008', record: 'RCV/17/08/0441', source: 'Incoming Records', kind: 'receiving' },
    mail: { title: 'MAIL ARCHIVE: 17/04', date: '19 NOV–12 DEC 2008', record: 'MAIL/17/08/0034', source: 'Local Correspondence', kind: 'mail' },
    note: { title: 'PERSONAL NOTE — OP-014', date: '02 DEC 2008', record: 'MEMO/17/08/0003', source: 'Correction History', kind: 'note' },
    transfer: { title: 'TRANSFER ORDER — OP-014', date: '03 DEC 2008', record: 'TRF/17/08/0031', source: 'Personnel', kind: 'transfer' },
    finalReport: { title: 'OP-014_FINAL_REPORT', date: '11 DEC 2008', record: 'FILE/17/08/0221', source: 'Outgoing Records', kind: 'finalReport' },
    fileHistory: { title: 'FILE CREATION HISTORY', date: '12 DEC 2008', record: 'HST/17/08/0912', source: 'Correction History', kind: 'fileHistory' },
    c12: { title: 'C-12 / TEMPORARY RECEIVING CARD', date: '05 NOV 2008', record: 'CARD/17/08/0012', source: 'Material Registry', kind: 'c12' }
  };

  const FACTS_BY_DOCUMENT = {
    dispatch: ['18 winter and medical supply kits left the store on 19 November.'],
    returned: ['One unopened kit was returned to stock on 20 November.'],
    summary: ['The summary records 18 delivered and does not subtract the returned kit.'],
    roster: ['The receiving roster contains 16 numbered recipients; OP-014 appears separately as a records clerk.'],
    destination: ['K-12 closed on 03 November. A local C-12 entry was created on 05 November.'],
    receiving: ['The receiving form has 17 accepted entries: R-01 through R-16 and the anonymous TEMP-00.'],
    mail: ['OP-014 questioned the destination and count; OP-015 asked that the official summary remain unchanged.'],
    note: ['OP-014 kept a carbon copy and knew the receiving record did not fit the summary.'],
    transfer: ['OP-014’s transfer took effect on 03 December, ten days before the final report.'],
    finalReport: ['The 11 December report displays SIGNED: OP-014. Its properties are available separately.'],
    fileHistory: ['The creation history names OP-015 as the creator of OP-014_FINAL_REPORT.'],
    c12: ['C-12 was a temporary medical post outside the official destination directory. TEMP-00 asked to remain unnamed.']
  };

  const MAIL_MESSAGES = [
    {
      id: 'm1', date: '19 NOV 2008 · 07:20', from: 'OP-014', to: 'OP-015', subject: '17/04 / destination field',
      body: 'The destination field does not match the receiving form.', attachment: 'receiving_form_17-04.scan'
    },
    {
      id: 'm2', date: '19 NOV 2008 · 08:09', from: 'OP-015', to: 'OP-014', subject: 'RE: 17/04 / destination field',
      body: 'Do not enter C-12 in the official directory.', attachment: ''
    },
    {
      id: 'm3', date: '20 NOV 2008 · 17:02', from: 'OP-014', to: 'OP-015', subject: '17 receipts',
      body: 'There are seventeen receipts. The summary says eighteen.', attachment: 'return_receipt_0982.copy'
    },
    {
      id: 'm4', date: '21 NOV 2008 · 09:11', from: 'OP-015', to: 'OP-014', subject: 'RE: 17 receipts',
      body: 'Then the summary must remain unchanged.', attachment: ''
    },
    {
      id: 'm5', date: '12 DEC 2008 · 10:14', from: 'OP-015', to: 'LOCAL DRAFTS', subject: 'No recipient / saved locally',
      body: 'I used the account after your transfer. The original report could not remain in the archive.\n\nI have told myself it was to keep the original from being destroyed. That is not the same as saying who I was protecting.\n\nIf you read this from the old profile, do not treat the name on the report as an answer.', attachment: 'draft_status: unsent'
    }
  ];

  const MARKET_PRODUCTS = [
    { name: 'Vintage wired office keyboard', detail: 'Unbranded · PS/2 · Used', price: '€6.00', icon: '⌨', search: 'vintage wired office keyboard ps2 used' },
    { name: 'CD wallet with driver discs', detail: 'Mixed software · 1998–2004', price: '€3.00', icon: '◉', search: 'cd wallet driver discs software' },
    { name: 'Desktop label printer', detail: 'Powers on · No tape included', price: '€14.00', icon: '▤', search: 'desktop label printer' },
    { name: 'Box of assorted adapters', detail: 'Untested · 12 pieces', price: '€4.50', icon: '⌁', search: 'box assorted adapters untested' },
    { name: 'Office stationery lot', detail: 'Surplus · Sealed envelopes', price: '€2.00', icon: '▱', search: 'office stationery envelopes' },
    { name: 'Old office CD collection', detail: 'Warehouse clearance · Unchecked', price: '€8.50', icon: '◉', search: 'old office cd collection warehouse clearance lot 82914' }
  ];

  let state = loadState();
  let activeModal = null;
  let restoreRunning = false;
  let toastTimer = null;
  let audioContext = null;

  function cloneDefaults() {
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return cloneDefaults();
      const parsed = JSON.parse(raw);
      const fresh = cloneDefaults();
      return {
        ...fresh,
        ...parsed,
        puzzles: { ...fresh.puzzles, ...(parsed.puzzles || {}) },
        hints: { ...fresh.hints, ...(parsed.hints || {}) },
        answers: { ...fresh.answers, ...(parsed.answers || {}) },
        feedback: { ...fresh.feedback, ...(parsed.feedback || {}) },
        seenDocuments: Array.isArray(parsed.seenDocuments) ? parsed.seenDocuments : [],
        pinnedDocuments: Array.isArray(parsed.pinnedDocuments) ? parsed.pinnedDocuments : [],
        autoNotes: Array.isArray(parsed.autoNotes) ? parsed.autoNotes : []
      };
    } catch (error) {
      return cloneDefaults();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      // The demo remains playable in private browsing even if local storage is disabled.
    }
  }

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }

  function sound(kind = 'click') {
    if (!state.soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      audioContext = audioContext || new AudioCtx();
      if (audioContext.state === 'suspended') audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const now = audioContext.currentTime;
      oscillator.type = 'sine';
      oscillator.frequency.value = kind === 'open' ? 510 : kind === 'notice' ? 720 : 410;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(kind === 'notice' ? 0.035 : 0.023, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (kind === 'open' ? 0.12 : 0.075));
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(now);
      oscillator.stop(now + (kind === 'open' ? 0.13 : 0.085));
    } catch (error) {
      // Sound is optional and never affects the archive state.
    }
  }

  function addAutoNote(text) {
    if (!state.autoNotes.includes(text)) state.autoNotes.push(text);
  }

  function markDocumentRead(id) {
    if (!state.seenDocuments.includes(id)) {
      state.seenDocuments.push(id);
      (FACTS_BY_DOCUMENT[id] || []).forEach(addAutoNote);
    }
    if (id === 'c12' && state.destinationCardUnlocked) {
      addAutoNote('The hidden C-12 card describes a temporary medical post, not an official destination.');
    }
    if (id === 'mail' && state.signatureMailUnlocked) {
      // The later message is logged only after it has actually been opened in the mail viewer.
    }
  }

  function canOpenDocument(id) {
    if (!DOCS[id]) return false;
    if (id === 'c12' && !state.destinationCardUnlocked) return false;
    return true;
  }

  function openDocument(id) {
    if (!canOpenDocument(id)) return;
    markDocumentRead(id);
    activeModal = { type: 'document', id, mailId: 'm1', showProps: false };
    saveState();
    sound('open');
    render();
  }

  function setScreen(screen) {
    state.screen = screen;
    saveState();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function startMarketplaceReturn() {
    state.returnScreen = state.screen || 'home';
    state.stage = 'market';
    state.marketQuery = '';
    saveState();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function returnToArchive() {
    state.stage = 'app';
    if (state.pendingPrivateSale && state.boardSolved) {
      state.screen = 'ending-options';
    } else {
      state.screen = state.returnScreen || 'home';
    }
    state.pendingPrivateSale = false;
    saveState();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showToast(message, kind = 'notice') {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 2600);
    sound(kind);
  }

  function updateMarketFilter() {
    const query = (state.marketQuery || '').trim().toLowerCase();
    let visible = 0;
    document.querySelectorAll('[data-market-item]').forEach(element => {
      const match = !query || element.dataset.marketItem.includes(query);
      element.hidden = !match;
      if (match) visible += 1;
    });
    const empty = document.getElementById('market-empty-results');
    if (empty) empty.hidden = visible !== 0;
  }

  function fmtClock() {
    try {
      return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date());
    } catch (error) {
      return '--:--:--';
    }
  }

  function updateClocks() {
    document.querySelectorAll('[data-clock]').forEach(node => { node.textContent = fmtClock(); });
  }

  function render() {
    if (state.stage === 'inventory') {
      app.innerHTML = renderInventory();
    } else if (state.stage === 'restore') {
      app.innerHTML = renderRestore();
      startRestoreAnimation();
    } else if (state.stage === 'app') {
      app.innerHTML = renderLegacyApp();
    } else {
      app.innerHTML = renderMarketplace();
      updateMarketFilter();
    }
    if (activeModal) {
      app.insertAdjacentHTML('beforeend', renderModal());
    }
    updateClocks();
  }

  function renderMarketplace() {
    const ownedMarket = state.purchased;
    const products = MARKET_PRODUCTS.map((product, index) => `
      <article class="market-card" data-market-item="${esc(product.search)}">
        <div class="market-card-art" aria-hidden="true">${product.icon}</div>
        <h3>${esc(product.name)}</h3>
        <p>${esc(product.detail)}</p>
        <strong>${esc(product.price)}</strong>
      </article>
    `).join('');

    const sellPanel = ownedMarket ? `
      <section class="market-sell" aria-labelledby="owned-disc-title">
        <div class="market-kicker">YOUR LISTINGS · LOT #82914</div>
        <div class="market-sell-inner">
          <div class="box-art" aria-hidden="true"><span>6 mixed CD-ROMs</span><span>office clearance</span><div class="box-sticker">UNIT 17<br />MATERIAL REGISTRY<br />11/08 · COPY 03</div></div>
          <div>
            <h2 id="owned-disc-title">Old office CD collection</h2>
            <p>${state.soldOriginal
              ? 'The original disc has been transferred. The local read-only session is still open.'
              : state.listed
                ? 'The original is listed as untested media. Its condition and contents are not being shared outside this fictional marketplace.'
                : 'You still have the original CD-R. List it as an ordinary untested item, or include a close photo of the sticker. A buyer can only react to what the public listing shows.'}</p>
            ${state.soldOriginal ? `<span class="state-chip complete">SOLD · €120.00 · ARCHIVE_CONTROL</span>` : ''}
          </div>
        </div>
        ${!state.soldOriginal && !state.listed ? `
          <div class="market-listing-row">
            <label class="checkbox-line"><input id="sticker-photo" type="checkbox" ${state.pendingPrivateSale || state.listingPhoto ? 'checked' : ''} />
              <span>Include a clear photo of the disc sticker in the public listing.<br /><span class="muted">This may draw interest; only the visible label is disclosed.</span></span></label>
            <button class="btn-market" data-action="publish-listing">Publish listing</button>
          </div>` : ''}
        ${state.listed && !state.soldOriginal && !state.listingPhoto ? `
          <div class="market-listing-row"><div class="small muted">Listing is live without a sticker photo. No buyer message has arrived.</div>
            <button class="btn-market secondary" data-action="add-sticker-photo">Add sticker photo</button></div>` : ''}
        ${state.listed && state.listingPhoto ? `
          <div class="market-listing-row"><div class="small muted">Public photo attached: label text is readable. Listing status: ${state.soldOriginal ? 'sold' : 'active'}.</div></div>` : ''}
        ${renderBuyerThread()}
      </section>
    ` : '';

    const featured = !ownedMarket ? `
      <article class="market-listing" data-market-item="old office cd collection warehouse clearance lot 82914">
        <div class="market-product-art" aria-label="A box of mixed old office discs">
          <div class="box-art" aria-hidden="true"><span>OLD OFFICE MEDIA</span><span>mixed lot / untested</span><div class="box-sticker">ARCHIVE<br />LOT 04<br />2001–2010</div></div>
        </div>
        <div class="market-product-info">
          <div class="product-overline">LOT #82914 · OFFICE CLEARANCE</div>
          <h2>Old office CD collection</h2>
          <div class="product-meta"><span>Seller: <strong>warehouse_clearance</strong></span><span>Condition: <strong>Unchecked</strong></span></div>
          <p class="product-description">A mixed box of software and backup media from a closed office storage room. Contents have not been tested or catalogued. Sold as one lot.</p>
          <div class="product-actions">
            <div class="product-price">€8.50<small>Buyer protection included</small></div>
            <button class="btn-market" data-action="buy-lot">BUY LOT</button>
          </div>
        </div>
      </article>
    ` : `
      <article class="market-listing">
        <div class="market-product-art" aria-label="A box of mixed old office discs"><div class="box-art" aria-hidden="true"><span>ORDER #82914</span><span>${state.soldOriginal ? 'original transferred' : 'in your inventory'}</span><div class="box-sticker">UNIT 17<br />COPY 03</div></div></div>
        <div class="market-product-info">
          <div class="product-overline">PURCHASE COMPLETE · LOT #82914</div>
          <h2>Old office CD collection</h2>
          <div class="product-meta"><span>Seller: <strong>warehouse_clearance</strong></span><span>Condition: <strong>Unchecked</strong></span></div>
          <p class="product-description">The box is in your inventory. The archive itself is a local backup image; no external systems are contacted.</p>
          <div class="product-actions"><div class="product-price">€8.50<small>Order saved on this device</small></div>
            ${state.soldOriginal ? '<span class="state-chip">ORIGINAL TRANSFERRED</span>' : '<button class="btn-market secondary" data-action="open-inventory">Open inventory</button>'}
          </div>
        </div>
      </article>
    `;

    const backButton = ownedMarket && state.seenDocuments.length >= 3 ? `<button class="btn-market secondary" data-action="return-archive">Return to MATERIAL REGISTRY</button>` : '';
    return `
      <div class="market-screen">
        <header class="market-header">
          <div class="market-brand"><span class="brand-mark">s</span> secondhand / local</div>
          <label class="market-search"><input id="market-search" value="${esc(state.marketQuery)}" placeholder="Search listings" aria-label="Search listings" /><button type="button" data-action="search-listings" aria-label="Search">⌕</button></label>
          <nav class="market-nav" aria-label="Marketplace"><span>Browse</span><span>Saved</span><span>Messages</span><div class="market-account" aria-label="Account">you</div></nav>
        </header>
        <div class="market-content">
          <div class="market-crumb">Home&nbsp; / &nbsp;Computers &amp; office&nbsp; / &nbsp;Surplus media</div>
          <div class="market-welcome">
            <div><div class="market-kicker">A small local marketplace · November 2026</div><h1>${ownedMarket ? 'Your recent purchase' : 'Find something useful.'}</h1>
            <p>${ownedMarket ? 'The usual mix of office surplus, old electronics and things nobody has tested in years.' : 'Used goods from nearby sellers. No surprises promised; some listings are simply old things someone found in a cupboard.'}</p></div>
            <div class="market-saved"><span class="green-dot"></span> Saved on this device</div>
          </div>
          ${featured}
          ${sellPanel}
          ${backButton ? `<div style="display:flex;justify-content:flex-end;margin:-8px 0 20px">${backButton}</div>` : ''}
          <div class="market-subheading"><h2>More from this category</h2><span>Listed this week</span></div>
          <div class="market-grid" id="market-grid">${products}</div>
          <div class="market-empty" id="market-empty-results" hidden>No listings match that search.</div>
          <div class="market-info-strip"><span>Payments are simulated for this offline demo.</span><span>${ownedMarket ? `<button class="btn-market secondary" data-action="reset-demo">RESET DEMO</button>` : 'Collection only · No external services'}</span></div>
          ${!ownedMarket ? `<div class="small muted" style="text-align:right"><button class="btn-market secondary" data-action="reset-demo">RESET DEMO</button></div>` : ''}
        </div>
      </div>
      <div id="toast" class="toast" role="status" aria-live="polite"></div>
    `;
  }

  function renderBuyerThread() {
    if (!state.buyerMessage || !state.listingPhoto) return '';
    return `
      <section class="buyer-thread" aria-label="Marketplace message from ARCHIVE_CONTROL">
        <div class="buyer-thread-head"><div class="buyer-avatar">A</div><div><strong>ARCHIVE_CONTROL</strong><small>Local buyer account · Viewed your public listing</small></div></div>
        <div class="buyer-message">I saw LOT #82914 in the public listing. The photo shows a UNIT 17 “MATERIAL REGISTRY” disc. I buy retired office-software media and surplus lots; I can offer €120 for the original.

Please confirm whether you have made a copy.</div>
        ${state.buyerReply ? `<div class="buyer-reply">${esc(state.buyerReply)}</div>` : ''}
        ${state.soldOriginal ? `<div class="notice-box good">Offer accepted. The original is marked transferred. This is an in-game transaction only.</div>` : state.offerDeclined ? `<div class="notice-box">Offer declined. The listing remains visible, but this buyer has closed the offer.</div><div class="buyer-thread-actions" style="margin-top:10px"><button class="btn-market secondary" data-action="reopen-offer">Relist and reopen contact</button></div>` : `
          <div class="buyer-thread-actions">
            <button class="btn-market secondary" data-action="reply-buyer">Reply</button>
            <button class="btn-market" data-action="accept-offer">Accept €120 offer</button>
            <button class="btn-market secondary" data-action="decline-offer">Decline</button>
          </div>`}
      </section>
    `;
  }

  function renderInventory() {
    return `
      <div class="inventory-screen">
        <section class="inventory-window">
          <div class="old-titlebar"><span>ORDER #82914 · INVENTORY</span><span>LOCAL DEVICE · 28 NOV 2026</span></div>
          <div class="inventory-head"><div class="eyebrow muted">PURCHASE COMPLETE</div><h1>My inventory</h1><p>Old office CD collection · Seller: warehouse_clearance · €8.50</p></div>
          <div class="inventory-content">
            <div class="disc-tray">
              <div class="disc-stack" aria-label="Six mixed discs">
                <div class="disc"></div><div class="disc"></div>
                <button class="disc main-disc" data-action="inspect-disc" aria-label="Inspect the marked CD-R"><span class="disc-sticker">UNIT 17<br />MATERIAL REGISTRY<br />11/08<br />COPY 03</span></button>
              </div>
              <div class="disc-click-hint">SELECT THE LABELLED CD-R TO INSPECT</div>
            </div>
            <div class="inventory-details">
              <div class="eyebrow muted">CONTENTS · 6 ITEMS</div><h2>Mixed office media</h2>
              <p>The seller packed the collection in a plain cardboard sleeve. Most discs are unlabelled. One CD-R has a handwritten sticker.</p>
              <ul class="inventory-lines"><li><b>DVD-R · blank</b><span>× 2</span></li><li><b>Software CD-ROM</b><span>× 3</span></li><li><b>Marked CD-R</b><span>× 1 · selected</span></li></ul>
              <button class="win-btn primary" data-action="inspect-disc">Inspect marked CD-R</button>
            </div>
          </div>
          <div class="inventory-toolbar"><span>ORDER STATUS: COMPLETE · INVENTORY SAVED LOCALLY</span><button class="win-btn tiny" data-action="reset-demo">RESET DEMO</button></div>
        </section>
      </div>
      <div id="toast" class="toast" role="status" aria-live="polite"></div>
    `;
  }

  function renderRestore() {
    return `
      <div class="boot-screen">
        <section class="boot-window">
          <div class="old-titlebar"><span>LOCAL IMAGE MOUNT</span><span>NETWORK: DISCONNECTED</span></div>
          <div class="boot-content">
            <div class="boot-brand"><div class="registry-icon">MR</div><div><h1>MATERIAL REGISTRY 2.4</h1><p>UNIT 17 · LOCAL BACKUP ENVIRONMENT</p></div></div>
            <h2>RESTORING LOCAL SESSION...</h2>
            <div class="boot-profile">
              <div><span>USER</span><b>OP-014</b></div>
              <div><span>STATUS</span><b>RESTORED</b></div>
              <div><span>ARCHIVE</span><b>UNIT 17</b></div>
              <div><span>MODE</span><b>READ ONLY</b></div>
            </div>
            <div id="restore-log" class="boot-log" aria-live="polite">Waiting for local image verification...</div>
            <div class="boot-progress" aria-label="Restore progress"><span id="restore-progress"></span></div>
            <div class="boot-footer"><span>NO NETWORK CONNECTION · LOCAL BACKUP ONLY</span><button id="launch-archive" class="win-btn primary" data-action="launch-archive" disabled>Continue</button></div>
          </div>
          <div class="inventory-toolbar"><span>FICTIONAL ARCHIVE · NO REAL SYSTEMS ACCESSED</span><button class="win-btn tiny" data-action="reset-demo">RESET DEMO</button></div>
        </section>
      </div>
      <div id="toast" class="toast" role="status" aria-live="polite"></div>
    `;
  }

  function startRestoreAnimation() {
    if (restoreRunning) return;
    restoreRunning = true;
    const steps = [
      'Checking local volume label: UNIT_17_COPY03 ... OK',
      'Reading archived profile record: OP-014 ... RESTORED',
      'Session policy: READ ONLY ... ENFORCED',
      'Network adapter: NOT PRESENT'
    ];
    let index = 0;
    const progress = document.getElementById('restore-progress');
    const log = document.getElementById('restore-log');
    const button = document.getElementById('launch-archive');
    const tick = () => {
      if (state.stage !== 'restore' || !progress || !log || !button) {
        restoreRunning = false;
        return;
      }
      if (index < steps.length) {
        log.innerHTML += `${log.textContent.trim() ? '<br />' : ''}${esc(steps[index])}`;
        progress.style.width = `${Math.round(((index + 1) / steps.length) * 100)}%`;
        index += 1;
        setTimeout(tick, 380);
      } else {
        log.innerHTML += '<br />Profile checksum differs from current operator record. Archive remains available.';
        button.disabled = false;
        button.textContent = 'Launch MATERIAL REGISTRY';
        restoreRunning = false;
        sound('notice');
      }
    };
    setTimeout(tick, 260);
  }

  function renderLegacyApp() {
    return `
      <div class="legacy-desktop">
        <section class="legacy-app" aria-label="MATERIAL REGISTRY 2.4 offline application">
          <header class="legacy-titlebar">
            <div class="titlebar-left"><span class="tiny-app-icon">MR</span><span>MATERIAL REGISTRY 2.4 — UNIT 17</span></div>
            <div class="titlebar-right"><span class="session-meta">LOCAL SESSION: OP-014 · READ ONLY</span><span data-clock>${fmtClock()}</span><span class="title-control" aria-hidden="true">_</span><span class="title-control" aria-hidden="true">□</span></div>
          </header>
          <div class="legacy-menu"><button data-action="save-state">File</button><button data-action="menu-records">Records</button><button data-action="menu-tools">Tools</button><button data-action="menu-help">Help</button><span class="legacy-menuright">Unit 17 Material Registry · Build 2.4.08</span></div>
          <div class="legacy-banner">
            <div class="session-line"><span><b>OPERATOR:</b> OP-014 · PAK SON-CHOL</span><span><b>LAST SESSION:</b> 03.12.2008</span><span class="offline-badge">● LOCAL / OFFLINE</span></div>
            <div class="legacy-tools">
              ${state.seenDocuments.length >= 3 ? `<button class="win-btn tiny" data-action="marketplace-return">Marketplace</button>` : ''}
              <button class="win-btn tiny sound-button" data-action="toggle-sound" aria-label="Toggle optional sound">${state.soundEnabled ? 'Sound: ON' : 'Sound: OFF'}</button>
              <button class="win-btn tiny danger" data-action="reset-demo">RESET DEMO</button>
            </div>
          </div>
          <div class="legacy-layout">
            <aside class="legacy-sidebar">
              <div class="side-heading">UNIT 17 ARCHIVE</div>
              <nav class="side-nav" aria-label="Archive sections">
                ${NAV_ITEMS.map((item, index) => {
                  const groupStart = index === 0 || item.group !== NAV_ITEMS[index - 1].group;
                  return `${groupStart && index > 0 ? '<div class="side-divider"></div>' : ''}${groupStart ? `<div class="side-heading">${item.group}</div>` : ''}<button class="${state.screen === item.key ? 'active' : ''}" data-action="navigate" data-screen="${item.key}" ${item.key === 'puzzles' && !state.caseStarted ? 'title="Open CASE 17/04 to start the reconciliation"' : ''}><span class="side-icon">${item.icon}</span>${item.label}</button>`;
                }).join('')}
                ${state.boardSolved ? `<div class="side-divider"></div><div class="side-heading">DISPOSITION</div><button class="${state.screen === 'ending-options' ? 'active' : ''}" data-action="navigate" data-screen="ending-options"><span class="side-icon">▣</span>File disposition</button>${state.ending ? `<button class="${state.screen === 'ending' ? 'active' : ''}" data-action="navigate" data-screen="ending"><span class="side-icon">▣</span>Decision record</button>` : ''}` : ''}
              </nav>
              <div class="sidebar-note"><strong>LOCAL BACKUP IMAGE</strong>This archive runs read-only on this device. External systems and network services are not available.</div>
            </aside>
            <main class="legacy-main">${renderScreen()}</main>
          </div>
          <footer class="legacy-statusbar"><div class="statusbar-left"><span><i class="status-pip"></i>SESSION RESTORED</span><span>ARCHIVE: UNIT 17</span><span>MODE: READ ONLY</span></div><div class="statusbar-right"><span>LOCAL SAVE: ${state.seenDocuments.length + state.pinnedDocuments.length + Object.values(state.puzzles).filter(Boolean).length} EVENTS</span><span>28 NOV 2026 · <span data-clock>${fmtClock()}</span></span></div></footer>
        </section>
      </div>
      <div id="toast" class="toast" role="status" aria-live="polite"></div>
    `;
  }

  function pageHeading(kicker, title, description, actions = '') {
    return `<div class="screen-heading"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1><p>${description}</p></div>${actions ? `<div class="screen-heading-actions">${actions}</div>` : ''}</div>`;
  }

  function renderScreen() {
    switch (state.screen) {
      case 'incoming': return renderDocumentSection('INCOMING RECORDS', 'Original intake copies and receipt forms from case 17/04.', ['dispatch', 'returned', 'receiving']);
      case 'outgoing': return renderDocumentSection('OUTGOING RECORDS', 'Reports generated from the local material ledger.', ['summary', 'finalReport']);
      case 'registry': return renderDocumentSection('MATERIAL REGISTRY', 'Local destination and stock records. Cross-reference cards may be incomplete.', ['destination', ...(state.destinationCardUnlocked ? ['c12'] : [])]);
      case 'personnel': return renderDocumentSection('PERSONNEL', 'Staff records attached to the delivery and the later reconciliation.', ['roster', 'transfer']);
      case 'correspondence': return renderDocumentSection('LOCAL CORRESPONDENCE', 'Messages stored on the same local archive image. No remote mail server is configured.', ['mail']);
      case 'history': return renderDocumentSection('CORRECTION HISTORY', 'Notes and file properties from the local working copy.', ['note', 'fileHistory']);
      case 'tasks': return renderTasks();
      case 'puzzles': return renderPuzzleDesk();
      case 'board': return renderInvestigationBoard();
      case 'notes': return renderNotebook();
      case 'ending-options': return renderEndingOptions();
      case 'ending': return renderEndingScreen();
      case 'home':
      default: return renderHome();
    }
  }

  function renderHome() {
    const solved = Object.values(state.puzzles).filter(Boolean).length;
    const status = state.caseStarted ? 'IN REVIEW' : 'INCOMPLETE';
    return `
      ${pageHeading('LOCAL ARCHIVE · UNIT 17', 'Session overview', 'The restored account is still marked active. This copy is isolated from any network.', `<button class="win-btn" data-action="navigate" data-screen="tasks">Archived Tasks</button>`)}
      <div class="home-grid">
        <section class="legacy-panel">
          <div class="panel-heading"><span>ACTIVE TASK</span><span class="state-chip ${state.boardSolved ? 'complete' : state.caseStarted ? 'pending' : ''}">${state.boardSolved ? 'RECONSTRUCTED' : status}</span></div>
          <div class="panel-body">
            <div class="case-banner"><div class="case-code">CASE 17/04 · FINAL RECONCILIATION</div><h2>Delivery record does not balance</h2>
              <p>Compare the dispatch, return, receiving and personnel copies. The task was left unfinished in the restored profile. No instruction explains what the final count should mean.</p>
              ${state.caseStarted ? `<button class="win-btn primary" data-action="navigate" data-screen="puzzles">Open reconciliation desk</button> <button class="win-btn" data-action="navigate" data-screen="board">Investigation board</button>` : `<button class="win-btn primary" data-action="start-case">OPEN CASE 17/04</button>`}
            </div>
            <div class="case-stats"><div class="case-stat"><b>${state.seenDocuments.length}</b><span>RECORDS OPENED</span></div><div class="case-stat"><b>${solved}/3</b><span>CHECKS PASSED</span></div><div class="case-stat"><b>${state.pinnedDocuments.length}</b><span>EVIDENCE PINNED</span></div></div>
          </div>
        </section>
        <section class="legacy-panel"><div class="panel-heading"><span>PROFILE STATUS</span><span class="state-chip">LOCAL SESSION</span></div><div class="panel-body">
          <ul class="system-list"><li><div><strong>Operator</strong><small>OP-014 · PAK SON-CHOL</small></div><span class="record-tag">RESTORED</span></li><li><div><strong>Position</strong><small>Records Clerk</small></div><span class="record-tag">2008</span></li><li><div><strong>Last session</strong><small>03.12.2008</small></div><span class="record-tag">LOCAL</span></li><li><div><strong>Archive mode</strong><small>Read-only copy</small></div><span class="record-tag">OFFLINE</span></li></ul>
          <div class="notice-box" style="margin-top:12px">The application has not asked for a password. No external system is available in this demo.</div>
        </div></section>
        <section class="legacy-panel"><div class="panel-heading"><span>RECENT FILES</span><span class="muted">LOCAL INDEX</span></div><div class="panel-body"><div class="task-list">
          ${['dispatch', 'returned', 'summary'].map(id => `<div class="task-row"><div><strong>${DOCS[id].title}</strong><small>${DOCS[id].date} · ${DOCS[id].record}</small></div><button class="win-btn tiny" data-action="open-document" data-id="${id}">Open</button></div>`).join('')}
        </div></div></section>
        <section class="legacy-panel"><div class="panel-heading"><span>LOCAL STATUS</span><span class="muted">READ ONLY</span></div><div class="panel-body"><div class="notice-box warn">A profile marked “transferred” is still shown as the last active user. This status is a line in the backup, not a live connection.</div><p class="small muted" style="margin:12px 0 0">Fictional records and personnel. Built as a self-contained narrative exercise; no real military or government information is used.</p></div></section>
      </div>
    `;
  }

  function renderDocumentSection(kicker, description, ids) {
    const title = kicker.replaceAll(' ', ' ').toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());
    const records = ids.map(id => {
      const doc = DOCS[id];
      const pinned = state.pinnedDocuments.includes(id);
      return `<article class="index-card"><div><h3>${doc.title}</h3><p>${doc.date} · ARCHIVE ENTRY ${doc.record}</p></div><div class="index-card-meta">${pinned ? '<span class="state-chip complete">PINNED</span>' : ''}<button class="win-btn tiny" data-action="open-document" data-id="${id}">Open record</button></div></article>`;
    }).join('');
    const extra = kicker === 'MATERIAL REGISTRY' && !state.destinationCardUnlocked
      ? `<div class="notice-box" style="margin-top:12px">Linked card C-12 is not present in this index copy. The entry date is visible; the linked destination sheet is not.</div>`
      : kicker === 'LOCAL CORRESPONDENCE' && !state.signatureMailUnlocked
        ? `<div class="notice-box" style="margin-top:12px">One local draft remains indexed as unavailable. Its status is not explained in the mail archive.</div>`
        : '';
    const count = ids.length;
    return `${pageHeading(kicker, title, description)}<section class="legacy-panel"><div class="panel-heading"><span>${count} ARCHIVE ${count === 1 ? 'RECORD' : 'RECORDS'}</span><span class="muted">SELECT A ROW TO OPEN</span></div><div class="panel-body"><div class="doc-index">${records}</div>${extra}</div></section>`;
  }

  function renderTasks() {
    const started = state.caseStarted;
    const complete = state.boardSolved;
    return `
      ${pageHeading('ARCHIVED TASKS · QUEUE 04', 'Archived Tasks', 'A single unfinished reconciliation remains in the restored operator profile.')}
      <section class="legacy-panel"><div class="panel-heading"><span>QUEUE ITEM · CASE 17/04</span><span class="state-chip ${complete ? 'complete' : started ? 'pending' : ''}">${complete ? 'RECONSTRUCTED' : started ? 'IN PROGRESS' : 'INCOMPLETE'}</span></div><div class="panel-body">
        <div class="case-banner"><div class="case-code">FINAL RECONCILIATION · MATERIAL ISSUE / RECEIVING COPY</div><h2>CASE 17/04</h2><p>Dispatch, return and receiving copies disagree. The destination index was altered after the service point closed. A final report dated 11 December carries a signature from a user transferred on 03 December.</p>
        ${started ? `<div class="case-stats"><div class="case-stat"><b>${state.seenDocuments.length}</b><span>RECORDS OPENED</span></div><div class="case-stat"><b>${Object.values(state.puzzles).filter(Boolean).length}/3</b><span>RECONCILIATION CHECKS</span></div><div class="case-stat"><b>${state.pinnedDocuments.length}</b><span>BOARD EVIDENCE</span></div></div><div style="margin-top:13px;display:flex;gap:7px;flex-wrap:wrap"><button class="win-btn primary" data-action="navigate" data-screen="puzzles">Continue case</button><button class="win-btn" data-action="navigate" data-screen="board">Open investigation board</button></div>` : `<button class="win-btn primary" data-action="start-case">OPEN CASE 17/04</button>`}
        </div>
      </div></section>
      <section class="legacy-panel" style="margin-top:13px"><div class="panel-heading"><span>ARCHIVE TASK NOTE</span><span class="record-tag">TASK/17/04/FINAL</span></div><div class="panel-body"><div class="notice-box">The system has restored the old profile, not its permissions. All documents shown here are static files in this fictional local backup.</div></div></section>
    `;
  }

  function renderPuzzleDesk() {
    if (!state.caseStarted) {
      return `${pageHeading('CASE 17/04 · REVIEW', 'Reconciliation desk', 'The archived task has not been opened in this session.')}<div class="empty-state"><strong>No active review task</strong>Open CASE 17/04 in Archived Tasks to begin the three document checks.<br /><button class="win-btn primary" style="margin-top:12px" data-action="navigate" data-screen="tasks">Open Archived Tasks</button></div>`;
    }
    const balHint = 'A returned item is no longer with the receiving point. Reconcile the movement, not the final typed total.';
    const destHint = 'Put the closure and creation dates beside the dispatch date. Which entry still existed on 19 November?';
    const sigHint = 'The transfer date is earlier than the report date. Compare the visible signature with the file creator; metadata shows creation, not who physically approved it.';
    return `
      ${pageHeading('CASE 17/04 · THREE CHECKS', 'Reconciliation desk', 'Use the records, not an unexplained code. Each accepted check opens a related part of the local archive.', `<span class="state-chip">${Object.values(state.puzzles).filter(Boolean).length}/3 PASSED</span>`)}
      <div class="puzzle-intro">All three checks can be retried. A wrong answer does not lock the case. You can open the source forms from the archive sections or use a hint on any check.</div>
      <div class="puzzle-grid">
        ${renderBalancePuzzle(balHint)}
        ${renderDestinationPuzzle(destHint)}
        ${renderSignaturePuzzle(sigHint)}
      </div>
    `;
  }

  function renderBalancePuzzle(hint) {
    const solved = state.puzzles.balance;
    return `<section class="puzzle-card"><div class="puzzle-head"><h2>01 · INVENTORY BALANCE</h2><span class="state-chip ${solved ? 'complete' : ''}">${solved ? 'PASSED' : 'OPEN'}</span></div><div class="puzzle-body">
      <div class="puzzle-facts"><b>DISPATCH REGISTER:</b> 18 kits sent.<br /><b>RETURN RECEIPT:</b> 1 kit accepted back into stock.<br /><b>FINAL SUMMARY:</b> 18 kits marked delivered.</div>
      ${solved ? `<div class="completed-note">Accepted: 17 kits remained with the receiving point. The typed total on the final summary does not reconcile.</div>` : `<div class="puzzle-question">How many kits actually remained with the recipient?</div><div class="puzzle-form"><input id="balance-answer" data-answer="balance" type="number" min="0" max="99" inputmode="numeric" value="${esc(state.answers.balance || '')}" aria-label="Number of kits delivered" /><button class="win-btn primary" data-action="check-puzzle" data-puzzle="balance">Check answer</button></div>${state.hints.balance ? `<div class="puzzle-hint">HINT: ${hint}</div>` : ''}<div class="puzzle-feedback ${state.feedback.balance === 'correct' ? 'good' : ''}">${esc(state.feedback.balance && state.feedback.balance !== 'correct' ? state.feedback.balance : '')}</div>`}
      <div class="puzzle-foot"><span class="muted small">No limit on attempts</span>${!solved ? `<button class="win-btn tiny" data-action="show-hint" data-puzzle="balance">${state.hints.balance ? 'Hint shown' : 'Use hint'}</button>` : `<span class="state-chip complete">NOTEBOOK UPDATED</span>`}</div>
    </div></section>`;
  }

  function renderDestinationPuzzle(hint) {
    const solved = state.puzzles.destination;
    return `<section class="puzzle-card"><div class="puzzle-head"><h2>02 · DESTINATION TIMELINE</h2><span class="state-chip ${solved ? 'complete' : ''}">${solved ? 'PASSED' : 'OPEN'}</span></div><div class="puzzle-body">
      <table class="timeline-table"><thead><tr><th>Date</th><th>Index event</th></tr></thead><tbody><tr><td>03.11</td><td>K-12 closed</td></tr><tr><td>05.11</td><td>C-12 created</td></tr><tr><td>19.11</td><td>Shipment dispatched</td></tr><tr><td>20.11</td><td>One kit returned</td></tr><tr><td>21.11</td><td>Final summary entered</td></tr></tbody></table>
      ${solved ? `<div class="completed-note">Accepted: C-12 could receive the shipment. A linked local card is now available in Material Registry.</div>` : `<label class="puzzle-question" for="destination-answer">Which point could still have accepted the 19 November delivery?</label><div class="puzzle-form"><select id="destination-answer" data-answer="destination" aria-label="Choose the possible destination"><option value="">Select destination…</option><option value="K-12" ${state.answers.destination === 'K-12' ? 'selected' : ''}>K-12</option><option value="C-12" ${state.answers.destination === 'C-12' ? 'selected' : ''}>C-12</option><option value="neither" ${state.answers.destination === 'neither' ? 'selected' : ''}>Neither can be established</option></select><button class="win-btn primary" data-action="check-puzzle" data-puzzle="destination">Check answer</button></div>${state.hints.destination ? `<div class="puzzle-hint">HINT: ${hint}</div>` : ''}<div class="puzzle-feedback ${state.feedback.destination === 'correct' ? 'good' : ''}">${esc(state.feedback.destination && state.feedback.destination !== 'correct' ? state.feedback.destination : '')}</div>`}
      <div class="puzzle-foot"><span class="muted small">Compare the dates to dispatch</span>${!solved ? `<button class="win-btn tiny" data-action="show-hint" data-puzzle="destination">${state.hints.destination ? 'Hint shown' : 'Use hint'}</button>` : `<span class="state-chip complete">C-12 CARD AVAILABLE</span>`}</div>
    </div></section>`;
  }

  function renderSignaturePuzzle(hint) {
    const solved = state.puzzles.signature;
    return `<section class="puzzle-card span-two"><div class="puzzle-head"><h2>03 · SIGNATURE DISCREPANCY</h2><span class="state-chip ${solved ? 'complete' : ''}">${solved ? 'PASSED' : 'OPEN'}</span></div><div class="puzzle-body">
      <div class="puzzle-facts"><b>PERSONNEL:</b> OP-014 transferred · 03.12.2008<br /><b>OP-014_FINAL_REPORT:</b> SIGNED: OP-014 · 11.12.2008<br /><b>FILE PROPERTIES:</b> CREATED BY: OP-015</div>
      ${solved ? `<div class="completed-note">Accepted: OP-015 created the report after OP-014’s transfer. The OP-014 signature line identifies the profile used; it does not prove who authored or approved the file. A previously unavailable local message is now indexed.</div>` : `<div class="puzzle-question">What does this evidence establish—and what does it not establish?</div><div class="puzzle-form"><select id="signature-answer" data-answer="signature" aria-label="Interpret the signature evidence"><option value="">Select interpretation…</option><option value="op015" ${state.answers.signature === 'op015' ? 'selected' : ''}>OP-015 created the report; the OP-014 signature line alone does not prove the former operator authored it.</option><option value="signature-proof" ${state.answers.signature === 'signature-proof' ? 'selected' : ''}>The signature proves OP-014 personally approved the final report.</option><option value="automatic" ${state.answers.signature === 'automatic' ? 'selected' : ''}>The local registry automatically generated the report with no operator involvement.</option></select><button class="win-btn primary" data-action="check-puzzle" data-puzzle="signature">Check answer</button></div>${state.hints.signature ? `<div class="puzzle-hint">HINT: ${hint}</div>` : ''}<div class="puzzle-feedback ${state.feedback.signature === 'correct' ? 'good' : ''}">${esc(state.feedback.signature && state.feedback.signature !== 'correct' ? state.feedback.signature : '')}</div>`}
      <div class="puzzle-foot"><span class="muted small">A file property is evidence of creation, not a complete account of motive.</span>${!solved ? `<button class="win-btn tiny" data-action="show-hint" data-puzzle="signature">${state.hints.signature ? 'Hint shown' : 'Use hint'}</button>` : `<span class="state-chip complete">LOCAL DRAFT RESTORED</span>`}</div>
    </div></section>`;
  }

  function renderInvestigationBoard() {
    if (!state.caseStarted) {
      return `${pageHeading('CASE 17/04 · EVIDENCE REVIEW', 'Investigation Board', 'Pin records from their document windows, then connect the evidence.')}<div class="empty-state"><strong>Board not opened</strong>Start CASE 17/04 in Archived Tasks before submitting a reconstruction.<br /><button class="win-btn primary" style="margin-top:12px" data-action="navigate" data-screen="tasks">Open Archived Tasks</button></div>`;
    }
    const allSolved = Object.values(state.puzzles).every(Boolean);
    const pins = state.pinnedDocuments.map(id => `<span class="evidence-chip">${DOCS[id].title}<button data-action="unpin-document" data-id="${id}" aria-label="Remove ${DOCS[id].title} from board" title="Remove from board">×</button></span>`).join('');
    const selectWithValue = key => {
      let html = `<option value="">Select pinned record…</option>`;
      for (const id of state.pinnedDocuments) html += `<option value="${id}" ${state.answers[key] === id ? 'selected' : ''}>${DOCS[id].title}</option>`;
      return `<select class="board-select" data-board-answer="${key}" aria-label="Choose evidence for ${key}">${html}</select>`;
    };
    const rowSelect = (key, values, label) => `<select class="board-select" data-board-answer="${key}" aria-label="${label}"><option value="">Choose a finding…</option>${values.map(item => `<option value="${item.value}" ${state.answers[key] === item.value ? 'selected' : ''}>${item.label}</option>`).join('')}</select>`;
    const completeMsg = state.boardSolved ? `<div class="notice-box good board-result"><b>RECONSTRUCTION ACCEPTED.</b> The three evidence chains are saved to the local notebook. The archive still cannot tell you why either operator made those choices.</div>` : '';
    return `
      ${pageHeading('CASE 17/04 · EVIDENCE REVIEW', 'Investigation Board', 'Pin original records and connect them to the most defensible reading. The board will not choose a motive for you.', `<span class="state-chip ${allSolved ? 'complete' : 'pending'}">${allSolved ? 'READY TO SUBMIT' : 'CHECKS ' + Object.values(state.puzzles).filter(Boolean).length + '/3'}</span>`)}
      <div class="board-intro"><p>Open a document and choose <b>PIN EVIDENCE</b>. Then use the two record fields and a finding on each line to build a chain. This board stores only your selections on this device.</p><button class="win-btn tiny" data-action="navigate" data-screen="puzzles">Reconciliation desk</button></div>
      <section class="evidence-tray"><h2>PINNED EVIDENCE · ${state.pinnedDocuments.length}</h2><div class="evidence-chips">${pins || `<span class="muted small">No evidence pinned. Begin with the dispatch, return, destination, transfer and final-report records.</span>`}</div></section>
      ${!allSolved ? `<div class="notice-box warn" style="margin-bottom:12px">Complete the three reconciliation checks before submitting a reconstruction. You can pin evidence now.</div>` : ''}
      <div class="board-links">
        <section class="board-link"><div class="board-link-title"><strong>LINK 01 · QUANTITY</strong><small>What remained after the return?</small></div><div class="board-link-fields">${selectWithValue('countA')}<div class="board-arrow">+</div>${selectWithValue('countB')}<div class="board-conclusion"><label>FINDING</label>${rowSelect('countClaim', [{ value: 'seventeen', label: '17 remained; the summary’s 18 is inconsistent.' }, { value: 'eighteen', label: '18 were delivered; the return was already included.' }, { value: 'unknown', label: 'The records do not permit a count.' }], 'Choose quantity finding')}</div></div></section>
        <section class="board-link"><div class="board-link-title"><strong>LINK 02 · DESTINATION</strong><small>Which entry still existed on dispatch day?</small></div><div class="board-link-fields">${selectWithValue('destA')}<div class="board-arrow">+</div>${selectWithValue('destB')}<div class="board-conclusion"><label>FINDING</label>${rowSelect('destClaim', [{ value: 'c12', label: 'C-12 could receive it; K-12 was already closed.' }, { value: 'k12', label: 'K-12 remained the only valid destination.' }, { value: 'none', label: 'No destination can be inferred from these records.' }], 'Choose destination finding')}</div></div></section>
        <section class="board-link"><div class="board-link-title"><strong>LINK 03 · AUTHORSHIP</strong><small>Separate the user label from file creation.</small></div><div class="board-link-fields">${selectWithValue('authA')}<div class="board-arrow">+</div>${selectWithValue('authB')}<div class="board-conclusion"><label>FINDING</label>${rowSelect('authClaim', [{ value: 'op015', label: 'OP-015 created it under the OP-014 label; authorship is not proved by that label.' }, { value: 'op014', label: 'OP-014 must have created and signed it personally.' }, { value: 'system', label: 'The report was generated without either operator.' }], 'Choose authorship finding')}</div></div></section>
      </div>
      ${completeMsg}
      <div class="board-result puzzle-feedback ${state.feedback.board === 'correct' ? 'good' : ''}" aria-live="polite">${esc(state.feedback.board && state.feedback.board !== 'correct' ? state.feedback.board : '')}</div>
      <div class="board-footer"><span class="muted small">${state.boardSolved ? 'Your chain is saved. You may revisit and revise the disposition.' : 'No attempt limit. A sound conclusion needs more than a signature line.'}</span><div style="display:flex;gap:7px;flex-wrap:wrap">${state.boardSolved ? `<button class="win-btn primary" data-action="navigate" data-screen="ending-options">File disposition</button>` : `<button class="win-btn primary" data-action="submit-board" ${allSolved ? '' : 'disabled'}>Submit reconstruction</button>`}</div></div>
    `;
  }

  function renderNotebook() {
    return `
      ${pageHeading('LOCAL WORKING NOTES · AUTO-SAVED', 'Notes', 'Facts are added when their source is opened. Your own notes remain separate and private to this browser.')}
      <div class="notes-layout">
        <section class="legacy-panel"><div class="panel-heading"><span>PLAYER NOTEBOOK</span><span class="muted">LOCAL TEXT</span></div><div class="panel-body"><div class="notes-paper"><h2>My notes</h2><textarea id="manual-notes" aria-label="Write your own investigation notes" placeholder="Write a theory, question or connection…">${esc(state.manualNotes)}</textarea><div style="display:flex;justify-content:space-between;margin-top:7px;color:#89928c;font-size:9px"><span>Saved automatically on this device.</span><span id="note-char-count">${state.manualNotes.length} characters</span></div></div></div></section>
        <section class="legacy-panel"><div class="panel-heading"><span>FACTS FOUND</span><span class="record-tag">${state.autoNotes.length} ENTRIES</span></div><div class="panel-body">${state.autoNotes.length ? `<ul class="auto-facts">${state.autoNotes.map(note => `<li>${esc(note)}</li>`).join('')}</ul>` : `<div class="no-facts">No facts recorded yet. Open an archive document; verified details will be added here. The notebook will not fill in unseen records.</div>`}</div></section>
      </div>
      <div style="margin-top:13px;display:flex;gap:7px;flex-wrap:wrap"><button class="win-btn" data-action="navigate" data-screen="home">Overview</button><button class="win-btn" data-action="navigate" data-screen="board">Investigation Board</button></div>
    `;
  }

  function renderEndingOptions() {
    if (!state.boardSolved) {
      return `${pageHeading('CASE 17/04 · DISPOSITION', 'File disposition', 'Complete the evidence review before deciding what to do with the archive.')}<div class="empty-state"><strong>No reconstruction submitted</strong>Pin the records, solve the reconciliation checks and submit your investigation board.<br /><button class="win-btn primary" style="margin-top:12px" data-action="navigate" data-screen="board">Return to Investigation Board</button></div>`;
    }
    return `
      ${pageHeading('CASE 17/04 · DISPOSITION', 'What should happen to the archive?', 'The reconstruction is saved. Choose what to do with the record; none of the available actions restores the people or choices behind it.')}
      <div class="ending-options">
        <div class="summary-slip"><b>YOUR RECONSTRUCTION:</b> 17 kits are supported by the receiving papers; C-12 could accept the shipment after K-12 closed; OP-015 created the report under OP-014’s profile after the transfer. The records do not settle whether that was concealment, protection, or both.</div>
        <div class="ending-choice-grid">
          <button class="ending-choice" data-action="choose-ending" data-ending="full"><strong>01 · FULL DISCLOSURE</strong><p>Publish the complete file, including C-12, TEMP-00 and all names in the local record.</p><small>Evidence intact · privacy surrendered</small></button>
          <button class="ending-choice" data-action="choose-ending" data-ending="redacted"><strong>02 · REDACTED REPORT</strong><p>Publish the changed totals and account-creation evidence. Withhold identities and the detailed C-12 card.</p><small>Limited exposure · less context</small></button>
          <button class="ending-choice" data-action="choose-ending" data-ending="private"><strong>03 · PRIVATE SALE</strong><p>Transfer the original disc to ARCHIVE_CONTROL for the €120 offer. You may still have to decide what the local copy means.</p><small>${state.soldOriginal ? 'Original already transferred · complete this ending' : state.offerDeclined ? 'Offer declined · a new listing can reopen contact' : 'Requires a public sticker photo and acceptance of the offer'}</small></button>
        </div>
        <div class="notice-box" style="margin-top:12px">The buyer knows only the public listing and sticker photograph. Their interest is plausible for a surplus-media collector, but their urgency is not explained.</div>
      </div>
    `;
  }

  const ENDINGS = {
    full: {
      label: 'FULL DISCLOSURE', title: 'Everything entered the record.',
      body: 'You release the dispatch and return copies, the receiving form, the C-12 card and every name that survived in the local roster. The contradiction can no longer be dismissed as a bad total. It also makes TEMP-00 traceable to the people who asked to remain out of the directory. OP-014’s kept copy is vindicated as evidence, but the choice to keep it was never cost-free. The report does not say whether OP-015 kept the false line to protect someone, protect the office, or protect himself.'
    },
    redacted: {
      label: 'REDACTED REPORT', title: 'The discrepancy is public. The people are not.',
      body: 'You publish the count, the closed destination date, and the file properties showing OP-015 as creator after OP-014’s transfer. Names and the detailed C-12 card stay sealed. The account discrepancy can be checked without exposing the anonymous receipt, but the missing destination context gives future readers room to doubt the report. The archive is safer; its story is less complete.'
    },
    private: {
      label: 'PRIVATE SALE', title: 'The original changes hands.',
      body: 'You accept €120 and send the original CD-R to ARCHIVE_CONTROL. The buyer received a public sticker photo and a short reply, not access to the restored application. Your local backup remains on this device, but you have surrendered the one physical copy whose chain of custody you could explain. The offer did not say what the buyer plans to do with it.'
    }
  };

  function renderEndingScreen() {
    if (!state.ending || !ENDINGS[state.ending]) return renderEndingOptions();
    const ending = ENDINGS[state.ending];
    return `
      ${pageHeading('CASE 17/04 · LOCAL COPY', 'Decision record', 'This is the end of the playable archive. One file remains outside the demo.')}
      <section class="ending-screen-card"><div class="ending-screen-head"><div class="eyebrow">DISPOSITION SAVED · ${ending.label}</div><h2>${ending.title}</h2></div><div class="ending-screen-body"><p>${ending.body}</p><div class="notice-box">${state.ending === 'private' ? 'SALE RECORD: €120 · ORIGINAL DISC TRANSFERRED · PUBLIC PHOTO WAS VISIBLE TO THE BUYER.' : state.ending === 'full' ? 'RELEASE RECORD: COMPLETE LOCAL FILE · IDENTITIES INCLUDED.' : 'RELEASE RECORD: ACCOUNT AND COUNT EVIDENCE · IDENTITIES WITHHELD.'}</div>
        <div class="locked-file"><div><strong>FILE: OP-014 / LAST ENTRY</strong><small>STATUS: LOCKED · NOT INCLUDED IN THIS DEMO</small></div><button class="win-btn" data-action="open-locked">View file status</button></div>
        <div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:15px"><button class="win-btn primary" data-action="navigate" data-screen="ending-options">Change disposition</button><button class="win-btn" data-action="navigate" data-screen="home">Return to archive</button></div>
      </div></section>
    `;
  }

  function renderDocList(ids) {
    return `<div class="file-listing">${ids.map(id => {
      const doc = DOCS[id];
      return `<button class="file-entry" data-action="open-document" data-id="${id}"><span class="file-glyph">${id === 'mail' ? 'MSG' : id === 'note' ? 'TXT' : 'DOC'}</span><span><strong>${doc.title}</strong><small>${doc.date} · ${doc.record}</small></span><span class="record-tag" style="margin-left:auto">OPEN</span></button>`;
    }).join('')}</div>`;
  }

  function paperStart(doc) {
    return `<div class="paper"><div class="paper-head"><div class="paper-org">UNIT 17 · MATERIAL REGISTRY / LOCAL ARCHIVE COPY</div><h2>${doc.title}</h2><div class="paper-meta"><span>DATE: <strong>${doc.date}</strong></span><span>ARCHIVE ENTRY: <strong>${doc.record}</strong></span><span>FILE: <strong>${doc.source.toUpperCase()}</strong></span></div></div>`;
  }

  function paperEnd(extra = '') {
    return `${extra}<p class="paper-footnote">COPY 03 · READ-ONLY BACKUP · LOCAL ARCHIVE INDEX / NO REMOTE CONNECTION</p></div>`;
  }

  function renderPaper(id) {
    const doc = DOCS[id];
    const start = paperStart(doc);
    switch (id) {
      case 'dispatch':
        return start + `
          <div class="paper-stamp">RELEASED · 19 NOV 2008</div><p>Material issue for case 17/04. Outgoing quantity checked against sealed packages before handover to the route clerk.</p>
          <div class="paper-section-title">Items released</div><table class="paper-table"><thead><tr><th>Line</th><th>Description</th><th>Package range</th><th class="right">Qty</th></tr></thead><tbody><tr><td>W-01</td><td>Cold-weather issue set</td><td>17/04-W-01–08</td><td class="right">8</td></tr><tr><td>M-02</td><td>Basic medical support set</td><td>17/04-M-01–10</td><td class="right">10</td></tr><tr><td colspan="3"><b>TOTAL RELEASED</b></td><td class="right"><b>18</b></td></tr></tbody></table>
          <div class="paper-section-title">Handover</div><p>Route copy lists destination <b>K-12</b>. Receiving field on the attached slip is blank at dispatch. Driver's receipt recorded separately.</p>
          <div class="paper-sign"><span>ISSUED BY<br /><strong>STORE CLERK / OP-009</strong></span><span>RECEIVED FOR ROUTE<br /><strong>ROUTE COPY ATTACHED</strong></span></div>
        ` + paperEnd();
      case 'returned':
        return start + `
          <div class="paper-stamp">STOCK RETURN · ACCEPTED</div><p>One sealed package from case 17/04 was returned to the issuing store after the route was completed.</p>
          <table class="paper-table"><tbody><tr><th>Return quantity</th><td>01 kit</td></tr><tr><th>Package mark</th><td>17/04-W-08 · unopened</td></tr><tr><th>Reason entered</th><td>Route / destination discrepancy</td></tr><tr><th>Stock movement</th><td>Accepted back into available stock</td></tr><tr><th>Receiving point total</th><td>Not copied to this form</td></tr></tbody></table>
          <div class="paper-note">Margin note, pencil: “Do not strike the dispatch line until the receiving slip returns.” The note is not initialled.</div>
          <div class="paper-sign"><span>RETURNED BY<br /><strong>ROUTE CLERK / INITIALS ILLEGIBLE</strong></span><span>ENTERED<br /><strong>20.11.2008 · 16:42</strong></span></div>
        ` + paperEnd();
      case 'summary':
        return start + `
          <div class="paper-stamp">FINAL · FILED</div><p>Case 17/04 / material transfer reconciliation. Figures transcribed to the monthly summary.</p>
          <table class="paper-table"><thead><tr><th>Movement</th><th class="right">Quantity</th><th>Reference</th></tr></thead><tbody><tr><td>Released from store</td><td class="right">18</td><td>IN/17/08/4419</td></tr><tr><td>Returned to stock</td><td class="right">01</td><td>RET/17/08/0982</td></tr><tr><td>Delivered, as reported</td><td class="right"><b>18</b></td><td>RCV/17/08/0441</td></tr></tbody></table>
          <p>Receiving copy count: <b>17 entries</b>. No adjustment entered. Destination copied from release form: <b>K-12</b>.</p>
          <div class="paper-note">Reconciliation field: <span class="paper-redacted">NO ENTRY</span> &nbsp; / &nbsp; Variance reason: not supplied.</div>
          <div class="paper-sign"><span>PREPARED FROM<br /><strong>LOCAL COPIES</strong></span><span>ENTERED BY<br /><strong>OP-014 · 21.11.2008</strong></span></div>
        ` + paperEnd();
      case 'roster': {
        const rows = Array.from({ length: 16 }, (_, index) => `<tr><td>R-${String(index + 1).padStart(2, '0')}</td><td>Receiving line ${String(index + 1).padStart(2, '0')}</td><td>STANDARD ISSUE</td></tr>`).join('');
        return start + `
          <div class="paper-stamp">ATTACHED TO RECEIVING COPY</div><p>Temporary point roster extract. Personal names are omitted in this copy; receiving identifiers are retained for count control.</p>
          <table class="paper-table"><thead><tr><th>Identifier</th><th>Roster entry</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>
          <div class="paper-section-title">Administrative staff entry</div><table class="paper-table"><tbody><tr><th>OP-014 · PAK SON-CHOL</th><td>Records Clerk · profile last active 03.12.2008</td></tr><tr><th>OP-015</th><td>Records desk · local account holder</td></tr></tbody></table>
          <p>Recipient line TEMP-00 does not appear in this named roster extract.</p>
        ` + paperEnd();
      }
      case 'destination':
        return start + `
          <p>Local directory extract as retained with case 17/04. Entry dates copied from the change ledger.</p>
          <table class="paper-table"><thead><tr><th>Code</th><th>Index status</th><th>Effective date</th><th>Class</th></tr></thead><tbody><tr><td>K-12</td><td>CLOSED</td><td>03.11.2008</td><td>Registered point</td></tr><tr><td>C-12</td><td>ACTIVE · LOCAL ENTRY</td><td>05.11.2008</td><td>Temporary / linked card absent</td></tr></tbody></table>
          <div class="paper-note">The linked description field is not present in this copy of the index. The public destination list contains no C-12 entry.</div>
          <div class="paper-section-title">Change history</div><table class="paper-table"><tbody><tr><th>03.11.2008</th><td>K-12 closed in service-point ledger.</td></tr><tr><th>05.11.2008</th><td>C-12 temporary code added to local index; linked card not scanned.</td></tr></tbody></table>
          <p class="paper-footnote">Cross-reference: CARD/17/08/0012 is not present in this file copy.</p>
        ` + paperEnd();
      case 'receiving': {
        const ids = Array.from({ length: 16 }, (_, index) => `<tr><td>${String(index + 1).padStart(2, '0')}</td><td>R-${String(index + 1).padStart(2, '0')}</td><td>Accepted</td><td>✓</td></tr>`).join('');
        return start + `
          <div class="paper-stamp">RECEIVED COPY · CARBON</div><p>Receipt list returned with the delivery packet. Receiving point code is left blank on this copy.</p>
          <table class="paper-table"><thead><tr><th>No.</th><th>Recipient mark</th><th>Disposition</th><th>Initial</th></tr></thead><tbody>${ids}<tr><td>17</td><td>TEMP-00</td><td>Accepted · name withheld</td><td>—</td></tr></tbody></table>
          <div class="paper-sign"><span>ENTRIES ON THIS SHEET<br /><strong>17</strong></span><span>LOCATION FIELD<br /><strong>BLANK ON CARBON COPY</strong></span></div>
          <div class="paper-note">A thin line has been drawn through the location box, then erased. Paper remains indented where a code was written.</div>
        ` + paperEnd();
      }
      case 'note':
        return start + `
          <div class="paper-section-title">Loose sheet · found behind carbon copy</div><p>To be filed only if this packet is reconciled.</p>
          <div class="paper-note" style="margin-top:13px;min-height:175px;padding:16px 17px;font-size:11px;line-height:1.95">The receiving form has seventeen marks. I counted them twice because the last one is not a name.<br /><br />K-12 is closed in the index. The place we used is not in the book, and writing it there would make the temporary room visible to everyone who has no reason to look for it.<br /><br />I kept the first carbon. That is not the same as correcting the record.<br /><br />— P.S.C.</div>
          <div class="paper-sign"><span>AUTHOR<br /><strong>OP-014 (HANDWRITING MATCH NOT VERIFIED)</strong></span><span>DATE FOUND<br /><strong>02.12.2008</strong></span></div>
        ` + paperEnd();
      case 'transfer':
        return start + `
          <div class="paper-stamp">PERSONNEL COPY · EFFECTIVE</div><p>Administrative transfer notice for records-desk personnel.</p>
          <table class="paper-table"><tbody><tr><th>Operator</th><td>OP-014 · PAK SON-CHOL</td></tr><tr><th>Position</th><td>Records Clerk</td></tr><tr><th>Effective date</th><td><b>03.12.2008</b></td></tr><tr><th>Return of desk keys</th><td>Recorded · 03.12.2008</td></tr><tr><th>Account status</th><td>LOCAL PROFILE RETAINED · closeout not attached</td></tr><tr><th>Replacement desk</th><td>OP-015 · acting records desk</td></tr></tbody></table>
          <div class="paper-note">No account closeout or signature delegation form is included in this personnel copy.</div>
          <div class="paper-sign"><span>TRANSFER REGISTER<br /><strong>PERSONNEL OFFICE / COPY 2</strong></span><span>ACKNOWLEDGED<br /><strong>OP-014 · MARK PRESENT</strong></span></div>
        ` + paperEnd();
      case 'finalReport':
        return start + `
          <div class="paper-stamp">FINAL REPORT · VERSION 2</div><p>Case 17/04 / reconciliation closed. Totals and destination copied from the submitted summary.</p>
          <table class="paper-table"><tbody><tr><th>Destination</th><td>K-12</td></tr><tr><th>Quantity dispatched</th><td>18</td></tr><tr><th>Quantity delivered</th><td>18</td></tr><tr><th>Variance</th><td>0 · CLOSED</td></tr><tr><th>Supporting receipt count</th><td>17 marks · see RCV/17/08/0441</td></tr></tbody></table>
          <p>All fields have been accepted as complete. No amendment request is attached.</p>
          <div class="paper-sign"><span>SIGNED<br /><strong>OP-014</strong></span><span>DATE<br /><strong>11.12.2008</strong></span></div>
          <div class="paper-note" style="margin-top:17px">The name in the signature block is an account label. Select <b>PROPERTIES</b> above this scan to inspect the local file metadata.</div>
        ` + paperEnd();
      case 'fileHistory':
        return start + `
          <div class="paper-stamp">LOCAL FILE LOG · RECOVERED</div><p>Available entries from the file history table. The archive did not retain an authentication audit.</p>
          <table class="paper-table"><thead><tr><th>Timestamp</th><th>Action</th><th>User field</th><th>Result</th></tr></thead><tbody><tr><td>11.12 · 08:41</td><td>CREATE OP-014_FINAL_REPORT</td><td><b>OP-015</b></td><td>Saved</td></tr><tr><td>11.12 · 08:42</td><td>Signature block entered</td><td>OP-014</td><td>Saved</td></tr><tr><td>11.12 · 08:47</td><td>Version marked final</td><td>OP-015</td><td>Closed</td></tr><tr><td>12.12 · 09:02</td><td>Original working copy</td><td>—</td><td>NOT FOUND</td></tr></tbody></table>
          <div class="paper-note">The log records the application’s user field and file operations. It does not record who was at the desk or why the original copy is absent.</div>
          <div class="paper-sign"><span>RECOVERY TOOL<br /><strong>LOCAL INDEX REBUILD</strong></span><span>AUTHENTICATION AUDIT<br /><strong>NOT RETAINED</strong></span></div>
        ` + paperEnd();
      case 'c12':
        return start + `
          <div class="paper-stamp">LOCAL CARD · NOT IN PUBLIC DIRECTORY</div><p>Linked description recovered by the destination timeline check.</p>
          <table class="paper-table"><tbody><tr><th>Code</th><td><b>C-12</b></td></tr><tr><th>Created</th><td>05.11.2008 · local index</td></tr><tr><th>Function</th><td>Temporary medical post</td></tr><tr><th>Directory status</th><td>Not listed in official destination book</td></tr><tr><th>Receiving copy</th><td>17 accepted marks · R-01 through R-16 and TEMP-00</td></tr><tr><th>Temporary point term</th><td>Unspecified in this scan</td></tr></tbody></table>
          <div class="paper-note">One recipient requested that their name remain out of the local list. No authority field accompanies the request. The card does not say who approved the transfer.</div>
          <p>The surviving handwritten line below “location” has been removed from this scan.</p>
          <div class="paper-sign"><span>INDEXED BY<br /><strong>OP-014 · INITIALS P.S.C.</strong></span><span>PUBLIC DIRECTORY<br /><strong>ENTRY ABSENT</strong></span></div>
        ` + paperEnd();
      default:
        return start + '<p>Record not available.</p>' + paperEnd();
    }
  }

  function renderMailDocument(mailId) {
    const available = MAIL_MESSAGES.filter(message => message.id !== 'm5' || state.signatureMailUnlocked);
    const selected = available.find(message => message.id === mailId) || available[0];
    if (!selected) return '<div class="empty-state">No message selected.</div>';
    return `
      <div class="mail-window">
        <div class="mail-title"><div class="paper-org">LOCAL MESSAGE STORE · NO NETWORK TRANSPORT</div><h2>MAIL ARCHIVE: 17/04</h2><div class="paper-meta"><span>ARCHIVE ENTRY: <strong>${DOCS.mail.record}</strong></span><span>DATE RANGE: <strong>19 NOV–12 DEC 2008</strong></span></div></div>
        <div class="mail-list"><nav class="mail-list-nav" aria-label="Archived messages">${available.map(message => `<button class="mail-nav-item ${selected.id === message.id ? 'selected' : ''}" data-action="select-mail" data-mail-id="${message.id}"><strong>${message.from} → ${message.to}</strong><small>${message.date.split(' · ')[0]} · ${message.subject}</small></button>`).join('')}</nav>
          <article class="mail-content"><div class="mail-fields"><div><b>FROM:</b> ${selected.from}</div><div><b>TO:</b> ${selected.to}</div><div><b>DATE:</b> ${selected.date}</div></div><h3>${selected.subject}</h3><div class="mail-body">${esc(selected.body)}</div>${selected.attachment ? `<div class="mail-attachment"><span class="file-glyph">${selected.attachment.includes('draft') ? 'TXT' : 'SCAN'}</span><span>${selected.attachment}</span></div>` : ''}${selected.id === 'm5' ? '<div class="notice-box warn" style="margin-top:16px">Draft saved to the local archive after OP-014’s transfer. Recipient field is blank.</div>' : ''}</article>
        </div>
      </div>
    `;
  }

  function renderProperties(id) {
    const fileName = id === 'finalReport' ? 'OP-014_FINAL_REPORT' : DOCS[id].title;
    const creator = id === 'finalReport' ? 'OP-015' : id === 'fileHistory' ? 'LOCAL INDEX REBUILD' : 'OP-014';
    const created = id === 'finalReport' ? '11.12.2008 · 08:41' : DOCS[id].date;
    return `<div class="properties-panel"><h3>FILE PROPERTIES · ${fileName}</h3><div class="properties-grid"><span>FILE NAME</span><strong>${fileName}</strong><span>CREATED BY</span><strong>${creator}</strong><span>CREATED</span><strong>${created}</strong><span>LAST MODIFIED</span><strong>${id === 'finalReport' ? '11.12.2008 · 08:47' : 'RECOVERED COPY'}</strong><span>ACCESS</span><strong>LOCAL ARCHIVE · READ ONLY</strong><span>AUTHENTICATION AUDIT</span><strong>NOT RETAINED</strong></div></div>`;
  }

  function renderDocumentModal() {
    const id = activeModal.id;
    const doc = DOCS[id];
    if (!doc) return '';
    const isMail = id === 'mail';
    const wide = isMail || id === 'roster' || id === 'receiving';
    const pinned = state.pinnedDocuments.includes(id);
    const body = isMail ? renderMailDocument(activeModal.mailId) : renderPaper(id);
    return `
      <div class="modal-backdrop" data-action="backdrop-close">
        <section class="legacy-modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${doc.title}">
          <header class="modal-titlebar"><span>${doc.title} · ${doc.record}</span><button data-action="close-modal" aria-label="Close document">×</button></header>
          <div class="modal-toolbar"><div class="modal-toolbar-left"><span class="record-tag">DATE: ${doc.date}</span><span class="record-tag">ARCHIVE RECORD: ${doc.record}</span></div><div class="modal-toolbar-right">${id === 'finalReport' ? `<button class="win-btn tiny" data-action="document-properties">${activeModal.showProps ? 'Hide properties' : 'Properties'}</button>` : ''}<button class="win-btn tiny ${pinned ? 'primary' : ''}" data-action="pin-document" data-id="${id}">${pinned ? 'Evidence pinned' : 'Pin evidence'}</button></div></div>
          <div class="modal-body">${activeModal.showProps && id === 'finalReport' ? renderProperties(id) : ''}${body}</div>
          <footer class="simple-modal-actions"><button class="win-btn" data-action="close-modal">Close record</button></footer>
        </section>
      </div>
    `;
  }

  function renderModal() {
    if (!activeModal) return '';
    if (activeModal.type === 'document') return renderDocumentModal();
    if (activeModal.type === 'inspect') {
      return `<div class="modal-backdrop" data-action="backdrop-close"><section class="legacy-modal" role="dialog" aria-modal="true" aria-label="CD-R label inspection"><header class="modal-titlebar"><span>INVENTORY ITEM · CD-R INSPECTION</span><button data-action="close-modal" aria-label="Close">×</button></header><div class="simple-modal-body"><div class="eyebrow muted">HANDWRITTEN ADHESIVE LABEL</div><div class="sticker-large"><div><strong>UNIT 17</strong><b>MATERIAL REGISTRY</b><span>11/08</span><small>COPY 03</small></div></div><p>A plain CD-R. No publisher mark, printed sleeve or track record. The disc has not been verified by the seller.</p><div class="notice-box">Opening starts the bundled local backup in read-only mode. It does not connect to another computer or service.</div></div><footer class="simple-modal-actions"><button class="win-btn" data-action="close-modal">Not now</button><button class="win-btn primary" data-action="open-disc">OPEN</button></footer></section></div>`;
    }
    if (activeModal.type === 'reset') {
      return `<div class="modal-backdrop" data-action="backdrop-close"><section class="legacy-modal" role="dialog" aria-modal="true" aria-label="Reset demo"><header class="modal-titlebar"><span>RESET DEMO</span><button data-action="close-modal" aria-label="Close">×</button></header><div class="simple-modal-body"><h2>Clear this local investigation?</h2><p>All marketplace, document, puzzle and notebook progress saved in this browser will be removed. The demo will return to the marketplace.</p></div><footer class="simple-modal-actions"><button class="win-btn" data-action="close-modal">Cancel</button><button class="win-btn danger" data-action="confirm-reset">Reset progress</button></footer></section></div>`;
    }
    if (activeModal.type === 'reply') {
      return `<div class="modal-backdrop" data-action="backdrop-close"><section class="legacy-modal" role="dialog" aria-modal="true" aria-label="Reply to ARCHIVE_CONTROL"><header class="modal-titlebar"><span>LOCAL MARKETPLACE · REPLY</span><button data-action="close-modal" aria-label="Close">×</button></header><div class="simple-modal-body"><h2>Reply to ARCHIVE_CONTROL</h2><p>The buyer asked whether you made a copy. Choose a reply or leave the message unanswered. This exchange is fictional and remains on this device.</p><div style="display:grid;gap:8px;margin-top:14px"><button class="win-btn" data-action="buyer-reply-choice" data-reply="I have not made a separate copy.">“I have not made a separate copy.”</button><button class="win-btn" data-action="buyer-reply-choice" data-reply="I made a local copy before listing the original.">“I made a local copy before listing the original.”</button><button class="win-btn" data-action="buyer-reply-choice" data-reply="No reply sent.">Leave unanswered</button></div></div><footer class="simple-modal-actions"><button class="win-btn" data-action="close-modal">Cancel</button></footer></section></div>`;
    }
    if (activeModal.type === 'locked') {
      return `<div class="modal-backdrop" data-action="backdrop-close"><section class="legacy-modal" role="dialog" aria-modal="true" aria-label="Locked archive file"><header class="modal-titlebar"><span>ARCHIVE NOTICE · FILE ACCESS</span><button data-action="close-modal" aria-label="Close">×</button></header><div class="simple-modal-body"><div class="eyebrow muted">FILE: OP-014 / LAST ENTRY</div><h2>STATUS: LOCKED</h2><p>This file is an end-of-demo continuation hook. Its contents are not part of the local copy.</p><div class="notice-box warn">No password prompt or network unlock exists in this demo.</div></div><footer class="simple-modal-actions"><button class="win-btn primary" data-action="close-modal">Close</button></footer></section></div>`;
    }
    if (activeModal.type === 'help') {
      return `<div class="modal-backdrop" data-action="backdrop-close"><section class="legacy-modal" role="dialog" aria-modal="true" aria-label="MATERIAL REGISTRY help"><header class="modal-titlebar"><span>MATERIAL REGISTRY 2.4 · HELP</span><button data-action="close-modal" aria-label="Close">×</button></header><div class="simple-modal-body"><h2>Local archive copy</h2><p>This read-only application contains fictional records. Start CASE 17/04 from Archived Tasks, open and compare the records, and use the Reconciliation Desk to check your conclusions.</p><p>Documents open in separate record windows. Use <b>Pin evidence</b> to add a source to the Investigation Board. Notes and progress are saved only in this browser.</p><div class="notice-box">NETWORK: DISCONNECTED · NO REAL SYSTEM OR EXTERNAL SERVICE IS ACCESSED</div></div><footer class="simple-modal-actions"><button class="win-btn primary" data-action="close-modal">Close help</button></footer></section></div>`;
    }
    return '';
  }

  function openEnding(ending) {
    if (ending === 'private') {
      if (state.soldOriginal) {
        state.ending = 'private';
        state.screen = 'ending';
      } else {
        state.pendingPrivateSale = true;
        state.returnScreen = 'ending-options';
        state.stage = 'market';
        state.marketQuery = '';
      }
    } else {
      state.ending = ending;
      state.screen = 'ending';
    }
    activeModal = null;
    saveState();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function checkPuzzle(puzzle) {
    if (!state.caseStarted) {
      state.feedback[puzzle] = 'Open CASE 17/04 before entering an answer.';
      render();
      return;
    }
    if (state.puzzles[puzzle]) return;
    let answer = state.answers[puzzle] || '';
    if (puzzle === 'balance') {
      const input = document.getElementById('balance-answer');
      answer = input ? input.value.trim() : answer;
      state.answers.balance = answer;
      if (Number(answer) === 17 && String(answer).trim() !== '') {
        state.puzzles.balance = true;
        state.feedback.balance = 'correct';
        addAutoNote('The reconciled receiving total is 17 kits: 18 dispatched minus 1 returned.');
        state.autoNotes.push('The final summary’s quantity does not match the movement records.');
        state.autoNotes = [...new Set(state.autoNotes)];
      } else {
        state.feedback.balance = answer ? 'That figure does not reconcile the issue and return. Check the movement before trying again.' : 'Enter a number to check the count.';
      }
    } else if (puzzle === 'destination') {
      const input = document.getElementById('destination-answer');
      answer = input ? input.value : answer;
      state.answers.destination = answer;
      if (answer === 'C-12') {
        state.puzzles.destination = true;
        state.destinationCardUnlocked = true;
        state.feedback.destination = 'correct';
        addAutoNote('The dated index makes C-12 the only still-active local entry on 19 November; its linked card is now available.');
      } else {
        state.feedback.destination = answer ? 'The selection conflicts with the dates in the index. A closed entry could not receive a later delivery.' : 'Select a destination to check the timeline.';
      }
    } else if (puzzle === 'signature') {
      const input = document.getElementById('signature-answer');
      answer = input ? input.value : answer;
      state.answers.signature = answer;
      if (answer === 'op015') {
        state.puzzles.signature = true;
        state.signatureMailUnlocked = true;
        state.feedback.signature = 'correct';
        addAutoNote('The final report was created under OP-015 after OP-014’s transfer; the OP-014 signature field does not establish who authored it.');
        addAutoNote('A later OP-015 draft is now available in Local Correspondence. Its motive is not settled by the draft.');
      } else {
        state.feedback.signature = answer ? 'A displayed signature and a creator field are different kinds of evidence. The records do not establish a personal motive.' : 'Select an interpretation to check.';
      }
    }
    saveState();
    render();
    if (state.puzzles[puzzle]) showToast(puzzle === 'destination' ? 'Cross-reference available: C-12 / TEMPORARY RECEIVING CARD.' : puzzle === 'signature' ? 'Recovered local draft added to Local Correspondence.' : 'Reconciliation check accepted.', 'notice');
  }

  function pairMatches(a, b, x, y) {
    return (a === x && b === y) || (a === y && b === x);
  }

  function submitBoard() {
    if (!Object.values(state.puzzles).every(Boolean)) {
      state.feedback.board = 'Complete all three reconciliation checks before submitting the board.';
    } else if (state.pinnedDocuments.length < 5) {
      state.feedback.board = 'Pin the source records first. Open a document and select PIN EVIDENCE.';
    } else {
      const answers = state.answers;
      const pinnedPair = (a, b, x, y) => state.pinnedDocuments.includes(a) && state.pinnedDocuments.includes(b) && pairMatches(a, b, x, y);
      const countOk = pinnedPair(answers.countA, answers.countB, 'dispatch', 'returned') && answers.countClaim === 'seventeen';
      const destOk = pinnedPair(answers.destA, answers.destB, 'destination', 'dispatch') && answers.destClaim === 'c12';
      const authPairs = [
        pinnedPair(answers.authA, answers.authB, 'transfer', 'finalReport'),
        pinnedPair(answers.authA, answers.authB, 'transfer', 'fileHistory')
      ];
      const authOk = authPairs.some(Boolean) && answers.authClaim === 'op015';
      if (countOk && destOk && authOk) {
        state.boardSolved = true;
        state.feedback.board = 'correct';
        addAutoNote('Board reconstruction: dispatch and return support 17 delivered; the summary’s 18 is an unreconciled line.');
        addAutoNote('Board reconstruction: C-12 fits the timeline, but the directory omits its temporary medical function.');
        addAutoNote('Board reconstruction: OP-015 created the final file under the OP-014 label after transfer; the log cannot supply motive.');
      } else {
        state.feedback.board = 'One or more links do not support their finding. Compare the records pinned to each line and revise the chain.';
      }
    }
    saveState();
    render();
    if (state.boardSolved) showToast('Investigation board accepted. Choose a disposition when ready.', 'notice');
  }

  function resetDemo() {
    activeModal = { type: 'reset' };
    render();
  }

  function confirmReset() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (error) { /* ignore */ }
    state = cloneDefaults();
    activeModal = null;
    saveState();
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  app.addEventListener('click', event => {
    const actionTarget = event.target.closest('[data-action]');
    if (!actionTarget) return;
    const action = actionTarget.dataset.action;
    if (action === 'backdrop-close' && event.target === actionTarget) {
      activeModal = null; render(); return;
    }
    if (action === 'search-listings') {
      updateMarketFilter();
      document.getElementById('market-search')?.focus();
      return;
    }
    if (action === 'save-state') {
      saveState(); showToast('Local progress saved on this device.'); return;
    }
    if (action === 'menu-records') {
      setScreen('incoming'); return;
    }
    if (action === 'menu-tools') {
      setScreen(state.caseStarted ? 'puzzles' : 'tasks'); return;
    }
    if (action === 'menu-help') {
      activeModal = { type: 'help' }; render(); return;
    }
    if (action === 'buy-lot') {
      state.purchased = true;
      state.stage = 'inventory';
      activeModal = null;
      saveState(); render(); sound('notice'); return;
    }
    if (action === 'inspect-disc') {
      state.discInspected = true;
      activeModal = { type: 'inspect' };
      saveState(); render(); sound('open'); return;
    }
    if (action === 'open-disc') {
      activeModal = null;
      state.stage = 'restore';
      saveState(); render(); sound('open'); return;
    }
    if (action === 'launch-archive') {
      if (actionTarget.disabled || state.stage !== 'restore') return;
      state.stage = 'app'; state.screen = 'home';
      saveState(); render(); sound('open'); return;
    }
    if (action === 'open-inventory') {
      state.stage = 'inventory'; saveState(); render(); return;
    }
    if (action === 'navigate') {
      const screen = actionTarget.dataset.screen;
      if ((screen === 'puzzles' || screen === 'board') && !state.caseStarted) {
        state.screen = 'tasks';
      } else {
        state.screen = screen;
      }
      saveState(); render(); return;
    }
    if (action === 'start-case') {
      state.caseStarted = true;
      state.screen = 'home';
      saveState(); render(); showToast('CASE 17/04 opened in the local review queue.'); return;
    }
    if (action === 'open-document') {
      openDocument(actionTarget.dataset.id); return;
    }
    if (action === 'close-modal') {
      activeModal = null; render(); return;
    }
    if (action === 'pin-document') {
      const id = actionTarget.dataset.id;
      if (state.pinnedDocuments.includes(id)) state.pinnedDocuments = state.pinnedDocuments.filter(item => item !== id);
      else state.pinnedDocuments.push(id);
      saveState(); render(); return;
    }
    if (action === 'unpin-document') {
      state.pinnedDocuments = state.pinnedDocuments.filter(item => item !== actionTarget.dataset.id);
      saveState(); render(); return;
    }
    if (action === 'document-properties') {
      activeModal.showProps = !activeModal.showProps;
      render(); return;
    }
    if (action === 'select-mail') {
      activeModal.mailId = actionTarget.dataset.mailId;
      if (activeModal.mailId === 'm5' && state.signatureMailUnlocked) {
        addAutoNote('OP-015 states that he used OP-014’s account after the transfer; the draft does not make his reason certain.');
        saveState();
      }
      render(); return;
    }
    if (action === 'check-puzzle') {
      checkPuzzle(actionTarget.dataset.puzzle); return;
    }
    if (action === 'show-hint') {
      state.hints[actionTarget.dataset.puzzle] = true;
      saveState(); render(); return;
    }
    if (action === 'submit-board') {
      submitBoard(); return;
    }
    if (action === 'marketplace-return') {
      startMarketplaceReturn(); return;
    }
    if (action === 'return-archive') {
      returnToArchive(); return;
    }
    if (action === 'publish-listing') {
      const photo = document.getElementById('sticker-photo');
      state.listed = true;
      state.listingPhoto = Boolean(photo && photo.checked);
      state.buyerMessage = state.listingPhoto;
      state.offerDeclined = false;
      saveState(); render();
      if (state.buyerMessage) showToast('New message from ARCHIVE_CONTROL.');
      else showToast('Listing published without the sticker photo.');
      return;
    }
    if (action === 'add-sticker-photo') {
      state.listingPhoto = true;
      state.buyerMessage = true;
      state.offerDeclined = false;
      saveState(); render(); showToast('New message from ARCHIVE_CONTROL.'); return;
    }
    if (action === 'reply-buyer') {
      activeModal = { type: 'reply' }; render(); return;
    }
    if (action === 'buyer-reply-choice') {
      state.buyerReply = `YOU: ${actionTarget.dataset.reply}`;
      activeModal = null; saveState(); render(); showToast('Reply saved to the local message thread.'); return;
    }
    if (action === 'accept-offer') {
      state.soldOriginal = true;
      state.offerDeclined = false;
      state.buyerMessage = true;
      saveState(); render(); showToast('Original transferred for €120.00.'); return;
    }
    if (action === 'decline-offer') {
      state.offerDeclined = true;
      saveState(); render(); showToast('Offer declined.'); return;
    }
    if (action === 'reopen-offer') {
      state.offerDeclined = false;
      state.listed = true;
      state.listingPhoto = true;
      state.buyerMessage = true;
      saveState(); render(); showToast('Sticker listing reopened with ARCHIVE_CONTROL.'); return;
    }
    if (action === 'choose-ending') {
      openEnding(actionTarget.dataset.ending); return;
    }
    if (action === 'open-locked') {
      activeModal = { type: 'locked' }; render(); return;
    }
    if (action === 'toggle-sound') {
      state.soundEnabled = !state.soundEnabled;
      saveState(); render(); sound('click'); return;
    }
    if (action === 'reset-demo') {
      resetDemo(); return;
    }
    if (action === 'confirm-reset') {
      confirmReset(); return;
    }
  });

  app.addEventListener('input', event => {
    const target = event.target;
    if (target.id === 'manual-notes') {
      state.manualNotes = target.value;
      saveState();
      const count = document.getElementById('note-char-count');
      if (count) count.textContent = `${target.value.length} characters`;
    } else if (target.id === 'market-search') {
      state.marketQuery = target.value;
      updateMarketFilter();
    } else if (target.dataset.answer) {
      state.answers[target.dataset.answer] = target.value;
      saveState();
    } else if (target.dataset.boardAnswer) {
      state.answers[target.dataset.boardAnswer] = target.value;
      saveState();
    }
  });

  app.addEventListener('change', event => {
    const target = event.target;
    if (target.dataset.answer) {
      state.answers[target.dataset.answer] = target.value;
      saveState();
    }
    if (target.dataset.boardAnswer) {
      state.answers[target.dataset.boardAnswer] = target.value;
      saveState();
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && activeModal) {
      activeModal = null;
      render();
    }
  });

  render();
  setInterval(updateClocks, 1000);
})();
