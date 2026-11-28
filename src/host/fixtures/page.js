const loads = Number(sessionStorage.getItem('fixture-loads') ?? '0') + 1;
sessionStorage.setItem('fixture-loads', String(loads));
document.getElementById('reloads').textContent = `Page loads in this tab: ${loads}`;
window.fixtureMarker = 'alive';
window.renderView = () => {
  document.getElementById('view').textContent = `View: ${new URLSearchParams(location.search).get('view') ?? 'none'}`;
};
window.renderView();
