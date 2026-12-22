'use strict';
const contents = document.querySelector('#contents');
const objects = document.querySelector('#objects');
const mobile = matchMedia('(max-width:53rem)');
function setLayout() { contents.open = !mobile.matches; }
setLayout();
mobile.addEventListener('change', setLayout);
document.querySelector('#print').hidden = false;
document.querySelector('#print').onclick = () => window.print();
document.addEventListener('click', e => {
  if (!objects.contains(e.target) || e.target.closest('a')) objects.open = false;
  if (mobile.matches && (!contents.contains(e.target) || e.target.closest('a'))) contents.open = false;
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (objects.open) { objects.open = false; objects.querySelector('summary').focus(); }
    if (mobile.matches && contents.open) { contents.open = false; contents.querySelector('summary').focus(); }
  }
});
const rows = [...contents.querySelectorAll('.row')];
const starts = rows.map(el => document.querySelector(el.hash));
let active = -1;
function markSection() {
  let pos = 0;
  starts.forEach((el,i) => {if (el.getBoundingClientRect().top < innerHeight * 0.3) pos=i;});
  if (active === pos) return;
  if (active >= 0) rows[active].removeAttribute('aria-current');
  rows[pos].setAttribute('aria-current','location');
  active=pos;
}
addEventListener('scroll', markSection, {passive:true});
addEventListener('resize', markSection);
markSection();
const viewer = document.querySelector('#viewer');
const image = viewer.querySelector('img');
const zoom = document.querySelector('#resize');
function scaleImage() {
  const large=viewer.classList.toggle('large');
  zoom.textContent=large?'Fit to screen':'Zoom in';
  image.style.width=large?image.naturalWidth*2+'px':'';
  const pane=viewer.querySelector('.viewport');
  pane.scrollTop=(pane.scrollHeight-pane.clientHeight)/2;
  pane.scrollLeft=(pane.scrollWidth-pane.clientWidth)/2;
}
if(viewer.showModal){
  document.querySelectorAll('.zoom, .original').forEach(a => a.onclick = e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    image.alt=a.querySelector('img')?.alt || (a.closest('#fig-9') ? 'Original topographic map with the printed label “Northwestern Mare.”' : 'Original stratigraphic column with Chinese annotations.');
    image.src=a.href;
    viewer.querySelector('strong').textContent=a.dataset.label;
    viewer.classList.remove('large');
    zoom.textContent='Zoom in';
    image.style.width='';
    viewer.showModal();
  });
  zoom.onclick=scaleImage;
  image.onclick=scaleImage;
  viewer.onclick=e=>{ if(e.target===viewer)viewer.close(); };
}
