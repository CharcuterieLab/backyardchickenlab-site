// Hub finder: search box + topic chips filter the cards on hub pages.
(function () {
  var root = document.querySelector('[data-finder]');
  if (!root) return;
  var input = document.querySelector('[data-finder-input]');
  var chips = Array.prototype.slice.call(document.querySelectorAll('[data-chip]'));
  var empty = document.querySelector('[data-finder-empty]');
  var active = '';
  function apply() {
    var q = (input && input.value || '').trim().toLowerCase();
    var shown = 0;
    root.querySelectorAll('.cluster').forEach(function (group) {
      var any = 0;
      group.querySelectorAll('.card').forEach(function (c) {
        var ok = (!active || c.getAttribute('data-cluster') === active) && (!q || c.getAttribute('data-search').indexOf(q) !== -1);
        c.hidden = !ok;
        if (ok) any++;
      });
      group.hidden = any === 0;
      shown += any;
    });
    if (empty) empty.hidden = shown !== 0;
  }
  if (input) input.addEventListener('input', apply);
  chips.forEach(function (b) {
    b.addEventListener('click', function () {
      active = b.getAttribute('data-chip');
      chips.forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      apply();
    });
  });
})();
