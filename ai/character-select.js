const viewButtons = document.querySelectorAll('.selection-controls button');

for (const button of viewButtons) {
  button.addEventListener('click', () => {
    for (const viewButton of viewButtons) {
      const selected = viewButton === button;
      viewButton.setAttribute('aria-pressed', String(selected));
      document.getElementById(viewButton.getAttribute('aria-controls')).hidden = !selected;
    }
  });
}
