const header = document.querySelector('.site-header');
const menu = document.querySelector('.menu-toggle');
const root = document.documentElement;
root.classList.add('motion-ready');
const links = [...header.querySelectorAll('nav a[href^="#"]')];
const sections = links.map(link => document.querySelector(link.hash));

function toggleMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  header.classList.toggle('opened', open);
}

menu.addEventListener('click', () => toggleMenu(!header.classList.contains('opened')));
document.addEventListener('click', event => {
  if (!header.contains(event.target) || event.target.closest('a')) toggleMenu(false);
});
header.addEventListener('focusout', event => {
  if (event.relatedTarget && !header.contains(event.relatedTarget)) toggleMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && header.classList.contains('opened')) {
    toggleMenu(false);
    menu.focus();
  }
});
window.matchMedia('(max-width: 800px)').addEventListener('change', () => toggleMenu(false));

function syncNavigation() {
  header.classList.toggle('scrolled', window.scrollY > 24);
  const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  header.style.setProperty('--scroll-progress', Math.min(1, Math.max(0, window.scrollY / scrollable)).toFixed(4));
  const atBottom = Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight;
  const active = atBottom ? sections.at(-1) : sections.findLast(section =>
    section.getBoundingClientRect().top <= header.offsetHeight + 36
  );
  links.forEach((link, index) => {
    if (sections[index] === active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}

window.addEventListener('scroll', syncNavigation, { passive: true });
window.addEventListener('resize', syncNavigation);
syncNavigation();

// Keep the page feeling like a guided product tour. Content reveals as it enters the
// viewport, while the hero preview drifts just a little slower than the page.
const revealItems = [
  ...document.querySelectorAll('.import-feature, .feature-grid article, .tour, .motion-demo-head, .motion-demo-grid, .install .wrap, .faq, footer'),
];
revealItems.forEach(item => item.dataset.reveal = '');
if ('IntersectionObserver' in window) {
  const revealObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      revealObserver.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -10% 0px', threshold: .08 });
  revealItems.forEach(item => revealObserver.observe(item));
} else {
  revealItems.forEach(item => item.classList.add('is-visible'));
}

const hero = document.querySelector('.hero');
let motionFrame;
function syncHeroParallax() {
  if (!hero || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  cancelAnimationFrame(motionFrame);
  motionFrame = requestAnimationFrame(() => {
    const shift = Math.max(-28, Math.min(8, -window.scrollY * .045));
    hero.style.setProperty('--hero-shift', `${shift}px`);
  });
}
window.addEventListener('scroll', syncHeroParallax, { passive: true });
syncHeroParallax();

const slides = [...document.querySelectorAll('.slide-options button')];
const desktop = document.querySelector('.desktop');
const browser = document.querySelector('.browser');
const showcase = document.querySelector('.showcase');
browser.addEventListener('animationend', event => {
  if (event.animationName === 'browser-enter') browser.classList.add('is-entered');
});
const workspaceAlt = desktop.alt;
const compact = document.querySelector('.browser source');
const slideStatus = document.querySelector('.slide-status');
let current = 0;

function select(buttons, selected) {
  buttons.forEach(button => button.setAttribute('aria-pressed', String(button === selected)));
}

function showSlide(index) {
  current = (index + slides.length) % slides.length;
  const button = slides[current];
  select(slides, button);
  compact.srcset = './landing/' + button.dataset.compact + '.webp';
  desktop.src = './landing/' + button.dataset.screen + '.webp';
  desktop.alt = current === 0 ? workspaceAlt : 'Y-Tab 桌面 · ' + button.getAttribute('aria-label');
  slideStatus.textContent = desktop.alt + '，第 ' + (current + 1) + ' 张，共 ' + slides.length + ' 张';
  browser.classList.remove('is-switching');
  void browser.offsetWidth;
  browser.classList.add('is-switching');
  window.setTimeout(() => browser.classList.remove('is-switching'), 420);
}

slides.forEach((button, index) => button.addEventListener('click', () => showSlide(index)));
document.querySelector('.previous').addEventListener('click', () => showSlide(current - 1));
document.querySelector('.next').addEventListener('click', () => showSlide(current + 1));
document.querySelector('.showcase').addEventListener('keydown', event => {
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    showSlide(current + (event.key === 'ArrowRight' ? 1 : -1));
    if (slides.includes(event.target)) slides[current].focus({ preventScroll: true });
  }
});

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let slideTimer;
function startSlideAutoplay() {
  if (reducedMotion.matches) return;
  clearInterval(slideTimer);
  slideTimer = setInterval(() => showSlide(current + 1), 5600);
}
function stopSlideAutoplay() {
  clearInterval(slideTimer);
}
showcase.addEventListener('mouseenter', stopSlideAutoplay);
showcase.addEventListener('mouseleave', startSlideAutoplay);
showcase.addEventListener('focusin', stopSlideAutoplay);
showcase.addEventListener('focusout', event => {
  if (!showcase.contains(event.relatedTarget)) startSlideAutoplay();
});
startSlideAutoplay();

if (showcase && !reducedMotion.matches) {
  showcase.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    const rect = showcase.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - .5;
    const y = (event.clientY - rect.top) / rect.height - .5;
    browser.style.setProperty('--tilt-x', `${(x * 4.6).toFixed(2)}deg`);
    browser.style.setProperty('--tilt-y', `${(-y * 3.6).toFixed(2)}deg`);
    browser.style.setProperty('--glare-x', `${((x + .5) * 100).toFixed(1)}%`);
    browser.style.setProperty('--glare-y', `${((y + .5) * 100).toFixed(1)}%`);
  });
  showcase.addEventListener('pointerleave', () => {
    browser.style.setProperty('--tilt-x', '0deg');
    browser.style.setProperty('--tilt-y', '0deg');
    browser.style.setProperty('--glare-x', '50%');
    browser.style.setProperty('--glare-y', '50%');
  });
}

let startPoint;
desktop.addEventListener('touchstart', event => {
  startPoint = event.touches.length === 1 ? event.touches[0] : null;
}, { passive: true });
desktop.addEventListener('touchend', event => {
  if (!startPoint) return;
  const dx = event.changedTouches[0].clientX - startPoint.clientX;
  const dy = event.changedTouches[0].clientY - startPoint.clientY;
  if (Math.abs(dx) > Math.max(45, Math.abs(dy) * 1.5)) showSlide(current + (dx < 0 ? 1 : -1));
  startPoint = null;
}, { passive: true });

const features = [...document.querySelectorAll('.tour-options button')];
const screenshot = document.querySelector('.tour-preview img');
const tourPreview = document.querySelector('.tour-preview');
features.forEach(button => button.addEventListener('click', () => {
  select(features, button);
  tourPreview.classList.remove('is-switching');
  void tourPreview.offsetWidth;
  tourPreview.classList.add('is-switching');
  screenshot.src = './landing/' + button.dataset.image + '.webp';
  screenshot.alt = button.dataset.alt;
  window.setTimeout(() => tourPreview.classList.remove('is-switching'), 360);
}));

if (!reducedMotion.matches) {
  document.querySelectorAll('.feature-grid article').forEach(card => {
    card.addEventListener('pointermove', event => {
      if (event.pointerType === 'touch') return;
      const rect = card.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - .5;
      const y = (event.clientY - rect.top) / rect.height - .5;
      card.style.setProperty('--card-rotate-y', `${(x * 4).toFixed(2)}deg`);
      card.style.setProperty('--card-rotate-x', `${(-y * 3).toFixed(2)}deg`);
    });
    card.addEventListener('pointerleave', () => {
      card.style.setProperty('--card-rotate-x', '0deg');
      card.style.setProperty('--card-rotate-y', '0deg');
    });
  });
}

// The workflow panel is a small, real interaction instead of a passive illustration.
// It auto-advances only while visible and pauses as soon as the user takes control.
const demoWindow = document.querySelector('.motion-demo-window');
const demoSteps = [...document.querySelectorAll('[data-demo-step]')];
const demoTyping = document.querySelector('.demo-typing');
const demoCopy = {
  collect: '读取收藏夹',
  organize: '整理到工作桌面',
  find: '搜索设计'
};
let demoIndex = 0;
let demoTimer;
function showDemo(scene, userInitiated = false) {
  if (!demoWindow) return;
  const index = demoSteps.findIndex(step => step.dataset.demoStep === scene);
  if (index < 0) return;
  demoIndex = index;
  demoWindow.dataset.demoScene = scene;
  if (demoTyping) demoTyping.textContent = demoCopy[scene];
  demoSteps.forEach(step => step.setAttribute('aria-selected', String(step.dataset.demoStep === scene)));
  if (userInitiated) {
    window.clearInterval(demoTimer);
    if (!reducedMotion.matches) demoTimer = window.setInterval(() => showDemo(demoSteps[(demoIndex + 1) % demoSteps.length].dataset.demoStep), 4200);
  }
}
demoSteps.forEach(step => {
  step.addEventListener('click', () => showDemo(step.dataset.demoStep, true));
  step.addEventListener('keydown', event => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next = demoSteps[(demoIndex + (event.key === 'ArrowRight' ? 1 : -1) + demoSteps.length) % demoSteps.length];
    showDemo(next.dataset.demoStep, true);
    next.focus({ preventScroll: true });
  });
});
function startDemo() {
  if (!demoWindow || reducedMotion.matches) return;
  window.clearInterval(demoTimer);
  demoTimer = window.setInterval(() => showDemo(demoSteps[(demoIndex + 1) % demoSteps.length].dataset.demoStep), 4200);
}
function stopDemo() { window.clearInterval(demoTimer); }
if (demoWindow && 'IntersectionObserver' in window) {
  const demoObserver = new IntersectionObserver(entries => {
    if (entries[0].isIntersecting) startDemo();
    else stopDemo();
  }, { threshold: .35 });
  demoObserver.observe(demoWindow);
  demoWindow.addEventListener('mouseenter', stopDemo);
  demoWindow.addEventListener('mouseleave', startDemo);
  demoWindow.addEventListener('focusin', stopDemo);
  demoWindow.addEventListener('focusout', event => { if (!demoWindow.contains(event.relatedTarget)) startDemo(); });
}
showDemo('collect');

const dialog = document.querySelector('dialog');
function enlarge(image) {
  const preview = dialog.querySelector('img');
  preview.src = image.currentSrc || image.src;
  preview.alt = image.alt;
  dialog.showModal();
}
document.querySelector('.zoom').addEventListener('click', () => enlarge(desktop));
document.querySelectorAll('.feature-shot, .tour-preview').forEach(button => {
  button.addEventListener('click', () => enlarge(button.querySelector('img')));
});
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});

const copy = document.querySelector('.copy-address');
const feedback = document.querySelector('.copy-message');
let resetFeedback;
copy.addEventListener('click', async () => {
  const address = copy.querySelector('code');
  try {
    await navigator.clipboard.writeText(address.textContent);
    feedback.textContent = '已复制，请粘贴到 Chrome 地址栏';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(address);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    feedback.textContent = '地址已选中，请手动复制';
  }
  clearTimeout(resetFeedback);
  resetFeedback = setTimeout(() => { feedback.textContent = ''; }, 4000);
});
