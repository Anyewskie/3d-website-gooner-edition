const panel = document.querySelector('#simulation-panel');
const mobile = window.matchMedia('(max-width: 850px)');

// Keep the mobile view clear at first load; native details provides touch
// and keyboard expand/collapse while preserving every control and its state.
panel.open = !mobile.matches;
mobile.addEventListener('change', () => { panel.open = !mobile.matches; });
