const header = document.querySelector('.site-header');
const menu = document.querySelector('.menu-toggle');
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

const slides = [...document.querySelectorAll('.slide-options button')];
const desktop = document.querySelector('.desktop');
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
features.forEach(button => button.addEventListener('click', () => {
  select(features, button);
  screenshot.src = './landing/' + button.dataset.image + '.webp';
  screenshot.alt = button.dataset.alt;
}));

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
