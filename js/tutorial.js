const TUTORIAL_STORAGE_KEY = 'mantiq_tutorial_state_v1';

// Persistence schema
function getTutorialState() {
  try {
    const raw = localStorage.getItem(TUTORIAL_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn("Could not read tutorial state from localStorage", e);
  }
  return {
    tourCompleted: false,
    tourSkippedAt: null,
    viewsIntroduced: {
      sim: false, circuit: false, verilog: false,
      kmap: false, table: false, solution: false
    },
    kmapModesIntroduced: { normal: false, wrap: false, threeD: false },
    tipsSeenCount: 0
  };
}

function saveTutorialState(updater) {
  try {
    const state = getTutorialState();
    updater(state);
    localStorage.setItem(TUTORIAL_STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn("Could not save tutorial state to localStorage", e);
  }
}

// Development helper
function resetTutorialState() {
  try {
    localStorage.removeItem(TUTORIAL_STORAGE_KEY);
  } catch(e) {}
}

const TOUR_STEPS = [
  {
    selector: '#expression-input',
    title: 'Type an expression',
    body: `We typed <code>ABC + ABC'</code> for you. Letters side by side mean AND, <code>+</code> means OR and <code>'</code> means NOT. The answer appears below as you type.`,
    onEnter: () => { 
        const input = document.getElementById('expression-input');
        if (input) {
            input.value = "ABC + ABC'";
            input.dispatchEvent(new Event('input', { bubbles: true }));
        }
    }
  },
  {
    selector: '#sop-pos-btn',
    title: 'Two ways to write the answer',
    body: `<b>SOP</b> is ANDs joined by OR. <b>POS</b> is ORs joined by AND. Press this to switch, and every view follows.`
  },
  {
    selector: '#expr-status-btn',
    title: 'Share it',
    body: `This makes a link that opens Mantiq with your exact expression.`,
    onLeave: () => {
        const sharePopup = document.getElementById('share-popup');
        if (sharePopup) sharePopup.style.display = 'none';
    }
  },
  {
    selector: '#btn-view-sim, #simulation-container',
    title: 'Simulation',
    body: `Click an input to flip it between 0 and 1. Lit wires carry a 1. The original and the simplified circuit switch together, so you can see that they agree.`,
    onEnter: () => {
        const btn = document.getElementById('btn-view-sim');
        if (btn) btn.dispatchEvent(new Event('click', { bubbles: true }));
    }
  },
  {
    selector: '#btn-view-circuit, #svg-circuit-container',
    title: 'Diagram',
    body: `Both circuits drawn with standard gate symbols. The gear rebuilds them with only NAND or only NOR gates.`,
    onEnter: () => {
        const btn = document.getElementById('btn-view-circuit');
        if (btn) btn.dispatchEvent(new Event('click', { bubbles: true }));
    }
  },
  {
    selector: '#btn-view-breadboard, #breadboard-container',
    title: 'Breadboard',
    body: `The fewest chips that make your function, with every wire placed. Click a step to see where it goes, and flip the switches to test it.`,
    onEnter: () => {
        const btn = document.getElementById('btn-view-breadboard');
        if (btn) btn.dispatchEvent(new Event('click', { bubbles: true }));
    }
  },
  {
    selector: '#btn-view-verilog, #verilog-container',
    title: 'Verilog',
    body: `Your function as code: gate by gate, or in one <code>assign</code> line. Both can include a testbench.`,
    onEnter: () => {
        const btn = document.getElementById('btn-view-verilog');
        if (btn) btn.dispatchEvent(new Event('click', { bubbles: true }));
    }
  },
  {
    selector: '#btn-view-table, #truthtable-container',
    title: 'Truth table and waveform',
    body: `The output for every input combination, as a table and as signals over time. Save them as CSV and PNG.`,
    onEnter: () => {
        const btn = document.getElementById('btn-view-table');
        if (btn) btn.dispatchEvent(new Event('click', { bubbles: true }));
    }
  },
  {
    selector: '#btn-view-solution, #solution-container',
    title: 'Proofs',
    body: `The simplification step by step, with the law behind each step. Tap a step to see how its law works, or open <b>Laws</b> to choose which ones the proof may use. The Quine-McCluskey method is shown too.`,
    onEnter: () => {
        const btn = document.getElementById('btn-view-solution');
        if (btn) btn.dispatchEvent(new Event('click', { bubbles: true }));
    }
  },
  {
    selector: '#btn-view-kmap, #kmap-container',
    title: 'K-Map',
    body: `The truth table as a grid, where blocks of 1s become short terms. Click a cell to change it. We changed the expression to show a group that wraps around the edge.`,
    onEnter: () => {
        const input = document.getElementById('expression-input');
        if (input) {
            input.value = "A,B,C: m(0,1,2,5,6,7)";
            input.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const btn = document.getElementById('btn-view-kmap');
        if (btn) btn.dispatchEvent(new Event('click', { bubbles: true }));

        // Auto-select the 2nd solution once WASM worker results populate
        let attempts = 0;
        const checkInterval = setInterval(() => {
            attempts++;
            const cards = document.querySelectorAll('#solutions-carousel .solution-card');
            if (cards.length >= 2) {
                clearInterval(checkInterval);
                const secondCardText = cards[1].querySelector('.expr-text');
                if (secondCardText) secondCardText.click();
                else cards[1].click();
            } else if (attempts > 30) {
                clearInterval(checkInterval);
            }
        }, 100);
    }
  },
  {
    selector: '#btn-view-kmap, #kmap-container',
    title: 'The edges are neighbours',
    body: `This button slides the map across its own edges, so a split group comes back together.`,
    onEnter: () => {
        const toggleBtn = document.getElementById('kmap-view-toggle-btn');
        const wrap = document.getElementById('kmap-wrap-container');
        if (toggleBtn && wrap && wrap.style.display === 'none') {
            toggleBtn.dispatchEvent(new Event('click', { bubbles: true }));
        }
    }
  },
  {
    selector: '#kmap-wrap-container',
    title: 'Drag the map',
    body: `Left meets right, and top meets bottom. Drag to see it.`
  },
  {
    selector: '#solutions-carousel',
    title: 'More than one right answer',
    body: `This function has two answers that are equally short. Each gets a card. Click one to use it in every view.`,
    onEnter: () => {
        const cards = document.querySelectorAll('#solutions-carousel .solution-card');
        if (cards.length >= 2) {
            const secondCardText = cards[1].querySelector('.expr-text');
            if (secondCardText) secondCardText.click();
            else cards[1].click();
        }
    }
  },
  {
    selector: '#expression-input',
    title: 'Five variables',
    body: `From 5 variables on, one flat map is not enough. We typed <code>A,B,C,D,E: m(5,7,13,15,21,23,29,31)</code>, which lists the rows where the output is 1.`,
    onEnter: () => {
        const toggleBtn = document.getElementById('kmap-view-toggle-btn');
        const wrap = document.getElementById('kmap-wrap-container');
        if (toggleBtn && wrap && wrap.style.display !== 'none') {
             toggleBtn.dispatchEvent(new Event('click', { bubbles: true }));
        }
        const input = document.getElementById('expression-input');
        if (input) {
            input.value = "A,B,C,D,E: m(5,7,13,15,21,23,29,31)";
            input.dispatchEvent(new Event('input', { bubbles: true }));
        }
    }
  },
  {
    selector: '#kmap-3d-container',
    title: 'The same map in 3D',
    body: `The flat maps are now stacked as layers, and each cell is a cube.`,
    onEnter: () => {
        const toggleBtn = document.getElementById('kmap-view-toggle-btn');
        const threeD = document.getElementById('kmap-3d-container');
        if (toggleBtn && threeD && threeD.style.display === 'none') {
            toggleBtn.dispatchEvent(new Event('click', { bubbles: true }));
        }
    }
  },
  {
    selector: '#kmap-3d-container',
    title: 'Turn it around',
    body: `Drag to rotate and scroll to zoom. A group that runs through both layers is one solid block.`
  },
  {
    selector: '.theme-toggle-btn',
    title: 'That\'s the tour',
    body: `Every panel has a <b>?</b> button with a short explanation and a full lesson. All lessons are under <b>Learn</b> on the start page. This button switches between light and dark.`
  }
];

// -----------------------------------------
// Tour Engine
// -----------------------------------------
const TourEngine = {
  steps: [],
  index: 0,
  active: false,
  overlayEl: null,
  tooltipEl: null,
  conditionInterval: null,
  conditionMet: true,

  start(steps) {
    this.steps = steps;
    this.index = 0;
    this.active = true;
    document.body.classList.add('tour-active');
    this._buildOverlay();
    this._show(0);
  },

  next() { 
      if (!this.conditionMet) return;
      const currentStep = this.steps[this.index];
      if (currentStep && currentStep.onLeave) currentStep.onLeave();

      if (this.index < this.steps.length - 1) {
          this._show(++this.index);
      } else {
          this.end(true); 
      }
  },
  back() { 
      const currentStep = this.steps[this.index];
      if (currentStep && currentStep.onLeave) currentStep.onLeave();

      if (this.index > 0) this._show(--this.index); 
  },
  skip() { this.end(false); },

  end(completed) {
    this.active = false;
    document.body.classList.remove('tour-active');
    this._destroyOverlay();
    if (this.conditionInterval) {
        clearInterval(this.conditionInterval);
        this.conditionInterval = null;
    }
    const currentStep = this.steps[this.index];
    if (currentStep && currentStep.onLeave) currentStep.onLeave();

    const currentTargets = document.querySelectorAll(currentStep?.selector || '.tour-target');
    currentTargets.forEach(t => t.classList.remove('tour-target'));

    saveTutorialState(s => {
      s.tourCompleted = completed || s.tourCompleted;
      if (!completed) s.tourSkippedAt = Date.now();
    });
  },

  _show(i) {
    this.userDragged = false;
    const allTourTargets = document.querySelectorAll('.tour-target');
    allTourTargets.forEach(t => t.classList.remove('tour-target'));
    
    if (this.conditionInterval) {
        clearInterval(this.conditionInterval);
        this.conditionInterval = null;
    }
    if (this.visibilityInterval) {
        clearInterval(this.visibilityInterval);
        this.visibilityInterval = null;
    }

    const step = this.steps[i];
    if (step.onEnter) step.onEnter();
    
    let targets = Array.from(document.querySelectorAll(step.selector)).filter(t => {
        return window.getComputedStyle(t).display !== 'none';
    });
    
    if (!targets.length) {
        // graceful skip if a view is hidden on this device
        if (i < this.steps.length - 1) {
            this.index++;
            this._show(this.index);
        } else {
            this.end(true);
        }
        return; 
    }
    
    const SECTION_TO_NAV = {
        '#simulation-container': '#btn-view-sim',
        '#svg-circuit-container': '#btn-view-circuit',
        '#circuit-container': '#btn-view-circuit',
        '#breadboard-container': '#btn-view-breadboard',
        '#verilog-container': '#btn-view-verilog',
        '#truthtable-container': '#btn-view-table',
        '#solution-container': '#btn-view-solution',
        '#kmap-container': '#btn-view-kmap',
        '#kmap-wrap-container': '#btn-view-kmap',
        '#kmap-3d-container': '#btn-view-kmap'
    };

    targets.forEach(t => {
        t.classList.add('tour-target');
        for (const [secSel, navSel] of Object.entries(SECTION_TO_NAV)) {
            if (t.matches(secSel) || (t.querySelector && t.querySelector(secSel))) {
                const navBtn = document.querySelector(navSel);
                if (navBtn) navBtn.classList.add('tour-target');
            }
        }
    });
    const target = targets[targets.length - 1];

    // Function to render once target is visible
    const renderWhenReady = () => {
        target.scrollIntoView({ block: 'center', behavior: 'smooth' });
        
        this.conditionMet = !step.condition;
        if (step.condition && !step.condition()) {
            this.conditionInterval = setInterval(() => {
                if (!this.active) return;
                if (step.condition()) {
                    this.conditionMet = true;
                    clearInterval(this.conditionInterval);
                    this.conditionInterval = null;
                    const rect = target.getBoundingClientRect();
                    this._positionSpotlight(rect);
                    this._renderTooltip(step, rect);
                }
            }, 200);
        }

        setTimeout(() => {
          if (!this.active) return;
          const rect = target.getBoundingClientRect();
          this._positionSpotlight(rect);
          this._renderTooltip(step, rect);
        }, 300);
    };

    // Wait for the target to actually become visible (e.g. async worker results)
    if (target.getBoundingClientRect().height === 0) {
        this.visibilityInterval = setInterval(() => {
            if (!this.active) return;
            if (target.getBoundingClientRect().height !== 0) {
                clearInterval(this.visibilityInterval);
                this.visibilityInterval = null;
                renderWhenReady();
            }
        }, 100);
    } else {
        renderWhenReady();
    }
  },

  _buildOverlay() {
    this.overlayEl = document.createElement('div');
    this.overlayEl.className = 'tour-overlay';
    document.body.appendChild(this.overlayEl);
    
    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'tour-tooltip';
    this.tooltipEl.setAttribute('role', 'dialog');
    this.tooltipEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(this.tooltipEl);
    
    this.navEl = document.createElement('div');
    this.navEl.className = 'tour-bottom-nav';
    document.body.appendChild(this.navEl);
    
    this._boundUpdate = () => {
        if (!this.active) return;
        const targets = document.querySelectorAll(this.steps[this.index]?.selector);
        if (targets.length) {
            const target = targets[targets.length - 1];
            const rect = target.getBoundingClientRect();
            this._positionSpotlight(rect);
            this._renderTooltip(this.steps[this.index], rect);
        }
    };
    window.addEventListener('resize', this._boundUpdate);
    window.addEventListener('scroll', this._boundUpdate, true);

    // Draggable Tooltip Logic
    let isDragging = false, startX, startY, initialLeft, initialTop;
    this._onDragStart = (e) => {
        if (e.target.closest('#tour-drag-handle')) {
            if (e.type === 'touchstart' && e.cancelable) e.preventDefault();
            isDragging = true;
            this.userDragged = true;
            const clientX = e.touches ? e.touches[0].clientX : e.clientX;
            const clientY = e.touches ? e.touches[0].clientY : e.clientY;
            startX = clientX;
            startY = clientY;
            initialLeft = parseInt(this.tooltipEl.style.left || 0, 10);
            initialTop = parseInt(this.tooltipEl.style.top || 0, 10);
            document.body.style.userSelect = 'none';
        }
    };
    this._onDragMove = (e) => {
        if (!isDragging) return;
        if (e.cancelable) e.preventDefault();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        const dx = clientX - startX;
        const dy = clientY - startY;
        this.tooltipEl.style.left = `${initialLeft + dx}px`;
        this.tooltipEl.style.top = `${initialTop + dy}px`;
    };
    this._onDragEnd = () => {
        isDragging = false;
        document.body.style.userSelect = '';
    };
    window.addEventListener('mousedown', this._onDragStart);
    window.addEventListener('mousemove', this._onDragMove, { passive: false });
    window.addEventListener('mouseup', this._onDragEnd);
    window.addEventListener('touchstart', this._onDragStart, { passive: false });
    window.addEventListener('touchmove', this._onDragMove, { passive: false });
    window.addEventListener('touchend', this._onDragEnd);
  },

  _destroyOverlay() {
    if (this.overlayEl) this.overlayEl.remove();
    if (this.tooltipEl) this.tooltipEl.remove();
    if (this.navEl) this.navEl.remove();
    window.removeEventListener('resize', this._boundUpdate);
    window.removeEventListener('scroll', this._boundUpdate, true);
    window.removeEventListener('mousedown', this._onDragStart);
    window.removeEventListener('mousemove', this._onDragMove);
    window.removeEventListener('mouseup', this._onDragEnd);
    window.removeEventListener('touchstart', this._onDragStart);
    window.removeEventListener('touchmove', this._onDragMove);
    window.removeEventListener('touchend', this._onDragEnd);
  },

  _positionSpotlight(rect) {
    const p = 6; 
    this.overlayEl.style.boxShadow = '0 0 0 9999px rgba(0,0,0,.6)';
    this.overlayEl.style.width = `${rect.width + p*2}px`;
    this.overlayEl.style.height = `${rect.height + p*2}px`;
    this.overlayEl.style.top = `${rect.top - p}px`;
    this.overlayEl.style.left = `${rect.left - p}px`;
    this.overlayEl.style.borderRadius = '8px';
  },

  _renderTooltip(step, rect) {
    let dots = '';
    for(let i=0; i<this.steps.length; i++) {
        dots += `<span class="${i === this.index ? 'active' : ''}"></span>`;
    }
    
    const isLast = this.index === this.steps.length - 1;
    const btnStyle = this.conditionMet ? 'background: var(--accent); color: #fff; padding: 6px 16px; cursor: pointer; border: none; border-radius: 4px; font-weight: 500;' : 'background: var(--bg-secondary); color: var(--text-muted); padding: 6px 16px; cursor: not-allowed; border: 1px solid var(--border); border-radius: 4px; font-weight: 500;';
    const linkStyle = 'background: transparent; color: var(--text-secondary); border: none; cursor: pointer; padding: 6px 12px; font-weight: 500;';
    
    this.tooltipEl.innerHTML = `
      <div style="cursor: grab; padding-bottom: 8px; margin-bottom: 8px; border-bottom: 1px solid var(--border);" id="tour-drag-handle">
          <h3 style="margin: 0; font-size: 16px; user-select: none;">${step.title}</h3>
      </div>
      <p style="margin: 0; font-size: 14px; line-height: 1.4; color: var(--text-secondary);">${step.body}</p>
    `;

    this.navEl.innerHTML = `
        <div class="tour-progress-dots" style="flex-shrink: 0; margin-right: 16px;">${dots}</div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <button class="tour-btn-skip" style="${linkStyle}">Skip</button>
            ${this.index > 0 ? `<button class="tour-btn-back" style="${linkStyle}">Back</button>` : ''}
            <button class="tour-btn-next" style="${btnStyle}" ${!this.conditionMet ? 'disabled' : ''}>${isLast ? 'Finish' : 'Next'}</button>
        </div>
    `;

    const btnSkip = this.navEl.querySelector('.tour-btn-skip');
    if (btnSkip) btnSkip.onclick = () => TourEngine.skip();

    const btnBack = this.navEl.querySelector('.tour-btn-back');
    if (btnBack) btnBack.onclick = () => TourEngine.back();

    const btnNext = this.navEl.querySelector('.tour-btn-next');
    if (btnNext) btnNext.onclick = () => {
        if (this.conditionMet) TourEngine.next();
    };

    if (this.userDragged) return;

    const ttRect = this.tooltipEl.getBoundingClientRect();
    let top = rect.bottom + 16;
    let left = rect.left;
    
    if (top + ttRect.height > window.innerHeight - 60) {
        top = rect.top - ttRect.height - 16;
    }
    if (top < 16) {
        top = 16;
    }
    if (left + ttRect.width > window.innerWidth) {
        left = window.innerWidth - ttRect.width - 16;
    }
    if (left < 16) {
        left = 16;
    }
    
    this.tooltipEl.style.top = `${top}px`;
    this.tooltipEl.style.left = `${left}px`;
  }
};

// -----------------------------------------
// Concept Popovers
// -----------------------------------------
let currentPopover = null;

function showConceptPopover(btnEl, conceptKey) {
  closeConceptPopover();
  
  let note = CONCEPT_NOTES[conceptKey];
  
  if (conceptKey === 'kmap' && typeof kmapViewMode !== 'undefined') {
      if (kmapViewMode === 'wrap') note = CONCEPT_NOTES.kmap_wrap;
      if (kmapViewMode === '3d') note = CONCEPT_NOTES.kmap_3d;
  }

  if (!note) return;

  const learnKey = LEARN_CONTENT[conceptKey] ? conceptKey : null;

  const popover = document.createElement('div');
  popover.className = 'concept-popover';
  popover.setAttribute('role', 'dialog');
  popover.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
        <h4 style="margin: 0; font-size: 15px; color: var(--text-primary);">${note.title}</h4>
        <button class="popover-close-btn" style="background: transparent; border: none; color: var(--text-secondary); cursor: pointer; font-size: 18px; line-height: 1;">&times;</button>
    </div>
    <p style="margin: 0 0 12px 0; font-size: 13px; line-height: 1.5; color: var(--text-secondary);">${note.body}</p>
    <div style="background: var(--accent-light); padding: 8px; border-radius: 4px; font-size: 12px; border-left: 2px solid var(--accent); color: var(--text-primary);">
        <b>Tip:</b> ${note.tip}
    </div>
    ${learnKey ? `<button class="concept-popover-learn-btn" data-learn-key="${learnKey}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
        <span>Open the lesson</span>
    </button>` : ''}
  `;

  document.body.appendChild(popover);
  currentPopover = popover;

  const popoverClose = popover.querySelector('.popover-close-btn');
  if (popoverClose) popoverClose.onclick = closeConceptPopover;

  const learnBtn = popover.querySelector('.concept-popover-learn-btn');
  if (learnBtn) {
      learnBtn.addEventListener('click', () => {
          closeConceptPopover();
          openLearnPage(learnBtn.getAttribute('data-learn-key'));
      });
  }

  const rect = btnEl.getBoundingClientRect();
  const popRect = popover.getBoundingClientRect();
  
  let top = rect.bottom + 8;
  let left = rect.left;
  
  if (top + popRect.height > window.innerHeight) top = rect.top - popRect.height - 8;
  if (left + popRect.width > window.innerWidth) left = window.innerWidth - popRect.width - 16;
  
  popover.style.top = `${top}px`;
  popover.style.left = `${Math.max(16, left)}px`;

  setTimeout(() => {
    document.addEventListener('click', closePopoverOutside);
  }, 10);
}

function closeConceptPopover() {
  if (currentPopover) {
      currentPopover.remove();
      currentPopover = null;
  }
  document.removeEventListener('click', closePopoverOutside);
}

function closePopoverOutside(e) {
    if (currentPopover && !currentPopover.contains(e.target)) {
        closeConceptPopover();
    }
}

// -----------------------------------------
// Learn: the list of lessons, and one lesson at a time
// -----------------------------------------
const LEARN_ORDER = LEARN_GROUPS.flatMap(group => group.keys);

function renderLearnTable(table) {
    const row = (cells, tag) => `<tr>${cells.map(cell => `<${tag}>${cell}</${tag}>`).join('')}</tr>`;
    return `<div class="table-responsive"><table class="guide-table">${row(table.head, 'th')}${table.rows.map(cells => row(cells, 'td')).join('')}</table></div>`;
}

function renderLearnSection(sec) {
    const items = list => list.map(item => `<li>${item}</li>`).join('');
    return `
        <div class="learn-section">
            <h4>${sec.heading}</h4>
            ${sec.body ? `<p>${sec.body}</p>` : ''}
            ${sec.steps ? `<ol>${items(sec.steps)}</ol>` : ''}
            ${sec.table ? renderLearnTable(sec.table) : ''}
            ${sec.code ? `<pre>${escapeHtml(sec.code)}</pre>` : ''}
            ${sec.list ? `<ul>${items(sec.list)}</ul>` : ''}
            ${sec.after ? `<p>${sec.after}</p>` : ''}
        </div>
    `;
}

function showLearnWindow(title, tagline, bodyHtml, footerHtml) {
    let overlay = document.getElementById('learn-page-modal');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'learn-page-modal';
        overlay.className = 'modal-overlay learn-page-overlay';
        overlay.addEventListener('click', onLearnClick);
        document.body.appendChild(overlay);
    }
    overlay.innerHTML = `
        <div class="modal format-modal learn-page-modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
            <div class="modal-header">
                <div class="modal-header-info">
                    <div class="modal-header-icon">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
                    </div>
                    <div class="modal-header-text">
                        <h2>${title}</h2>
                        <div class="modal-subtitle">${tagline}</div>
                    </div>
                </div>
                <button class="modal-close" data-learn-close aria-label="Close">&times;</button>
            </div>
            <div class="modal-body format-guide-body learn-page-body" tabindex="-1">${bodyHtml}</div>
            ${footerHtml || ''}
        </div>
    `;
    overlay.style.display = 'flex';
    overlay.querySelector('.learn-page-body').focus({ preventScroll: true });
}

function openLearnIndex() {
    showLearnWindow('Learn digital logic', `${LEARN_ORDER.length} short lessons, from 0 and 1 to a working circuit`, LEARN_GROUPS.map(group => `
        <div class="learn-group">
            <h4>${group.title}</h4>
            ${group.keys.map(key => `
            <button type="button" class="learn-link" data-learn="${key}">
                <span class="learn-link-num">${LEARN_ORDER.indexOf(key) + 1}</span>
                <span><b>${LEARN_CONTENT[key].title}</b><small>${LEARN_CONTENT[key].tagline}</small></span>
            </button>`).join('')}
        </div>`).join(''));
}

function openLearnPage(key) {
    const lesson = LEARN_CONTENT[key];
    if (!lesson) return;
    const at = LEARN_ORDER.indexOf(key);
    const link = (to, label) => to ? `<button type="button" data-learn="${to}">${label}</button>` : '<span></span>';
    const tries = (lesson.tries || []).map(t =>
        `<button type="button" class="learn-try" data-expr="${escapeHtml(t.expr)}" data-view="${t.view}">${t.label || escapeHtml(t.expr)}</button>`).join('');
    showLearnWindow(lesson.title, lesson.tagline,
        lesson.sections.map(renderLearnSection).join('') +
        (tries ? `<div class="learn-section"><h4>Try it in Mantiq</h4><div class="learn-tries">${tries}</div></div>` : ''),
        `<div class="learn-nav">
            ${link(LEARN_ORDER[at - 1], '&larr; Previous')}
            <button type="button" data-learn="index">All lessons</button>
            ${link(LEARN_ORDER[at + 1], 'Next &rarr;')}
        </div>`);
}

function onLearnClick(e) {
    const close = () => { document.getElementById('learn-page-modal').style.display = 'none'; };
    if (e.target.closest('[data-learn-close]')) return close();
    const link = e.target.closest('[data-learn]');
    if (link) return link.dataset.learn === 'index' ? openLearnIndex() : openLearnPage(link.dataset.learn);
    const example = e.target.closest('.learn-try');
    if (example) {
        close();
        openExpressionInView(example.dataset.expr, example.dataset.view);
    }
}

// Types the expression, then opens the view once the app has taken it in. Until
// then the start page is still showing, and the previous expression can lock the view.
function openExpressionInView(expr, view) {
    const input = document.getElementById('expression-input');
    const button = document.getElementById(`btn-view-${view}`);
    if (!input || !button) return;
    input.value = expr;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    let tries = 0;
    const timer = setInterval(() => {
        const ready = !document.getElementById('app-root').classList.contains('landing') && normalizeExprForCompare(_state.computedForExpr) === normalizeExprForCompare(input.value) && !button.classList.contains('disabled');
        if (ready || ++tries > 60) {
            clearInterval(timer);
            if (ready) button.click();
        }
    }, 50);
}

// -----------------------------------------
// Setup & Wiring
// -----------------------------------------
function initTutorialSystem() {
    // 1. Wire Help FAB
    const fabBtn = document.getElementById('help-fab-btn');
    const fabMenu = document.getElementById('help-fab-menu');
    if (fabBtn && fabMenu) {
        fabBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            fabMenu.style.display = fabMenu.style.display === 'none' ? 'flex' : 'none';
        });
        document.addEventListener('click', (e) => {
            if (!fabMenu.contains(e.target)) fabMenu.style.display = 'none';
        });
        
        fabMenu.addEventListener('click', (e) => {
            const action = e.target.getAttribute('data-action');
            if (!action) return;
            fabMenu.style.display = 'none';
            
            if (action === 'tour') TourEngine.start(TOUR_STEPS);
            if (action === 'tips') openTipsModal();
            if (action === 'formats') {
                const el = document.getElementById('format-guide-popup');
                if (el) el.style.display = 'flex';
            }
            if (action === 'examples') {
                const el = document.getElementById('examples-popup');
                if (el) el.style.display = 'flex';
            }
            if (action === 'about') {
                const el = document.getElementById('about-popup');
                if (el) el.style.display = 'flex';
            }
        });
    }

    // 2. Build Tips Modal, wire the Learn button
    buildTipsModal();
    const learnBtn = document.getElementById('learn-btn');
    if (learnBtn) learnBtn.addEventListener('click', openLearnIndex);

    // 3. Delegate Concept Popover clicks
    document.body.addEventListener('click', (e) => {
        const btn = e.target.closest('.concept-info-btn');
        if (btn) {
            const concept = btn.getAttribute('data-concept');
            if (concept) showConceptPopover(btn, concept);
        }
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeConceptPopover();
    });

    // 4. The home page links to the lessons with app#learn
    const openLearnFromLink = () => { if (location.hash === '#learn') openLearnIndex(); };
    window.addEventListener('hashchange', openLearnFromLink);
    openLearnFromLink();

    // 5. Try Auto-Start Tour
    const checkAutoStart = setInterval(() => {
        if (window.wasmReady && document.getElementById('app-root') && document.getElementById('app-root').classList.contains('landing')) {
            const state = getTutorialState();
            if (!state.tourCompleted && !state.tourSkippedAt && location.hash !== '#learn') {
                setTimeout(() => TourEngine.start(TOUR_STEPS), 800);
            }
            clearInterval(checkAutoStart);
        } else if (window.wasmReady) {
            clearInterval(checkAutoStart);
        }
    }, 500);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTutorialSystem);
} else {
    initTutorialSystem();
}

// Tips Modal builder
function buildTipsModal() {
    const existingModal = document.getElementById('tips-popup');
    if (existingModal) return;

    const overlay = document.createElement('div');
    overlay.id = 'tips-popup';
    overlay.className = 'modal-overlay';
    overlay.style.display = 'none';

    let listHtml = '';
    PRO_TIPS.forEach(cat => {
        listHtml += `
            <div class="tips-category">
                <h4>${cat.category}</h4>
                ${cat.tips.map(tip => `<div class="tips-modal-item" style="font-size: 13px; color: var(--text-primary);">${tip}</div>`).join('')}
            </div>
        `;
    });

    overlay.innerHTML = `
        <div class="modal format-modal">
            <div class="modal-header">
                <div class="modal-header-info">
                    <div class="modal-header-icon">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M15 14c.2-.8.5-1.4 1.2-2A6 6 0 1 0 7.8 12c.7.6 1 1.2 1.2 2"/><line x1="9" y1="18" x2="15" y2="18"/><line x1="10" y1="21" x2="14" y2="21"/></svg>
                    </div>
                    <div class="modal-header-text">
                        <h2>Pro Tips</h2>
                        <div class="modal-subtitle">Small things that save time</div>
                    </div>
                </div>
                <button class="modal-close tips-close-btn">&times;</button>
            </div>
            <div class="modal-body format-guide-body tips-modal-list">
                ${listHtml}
            </div>
        </div>
    `;

    document.body.appendChild(overlay);
    const tipsClose = overlay.querySelector('.tips-close-btn');
    if (tipsClose) tipsClose.onclick = () => { overlay.style.display = 'none'; };
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.style.display = 'none';
    });
}

function openTipsModal() {
    const modal = document.getElementById('tips-popup');
    if (modal) modal.style.display = 'flex';
}
