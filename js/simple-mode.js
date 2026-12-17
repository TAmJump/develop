/* ぱっと見を簡易にするための小道具：要素を「詳細」の折りたたみへ移す（id・計算はそのまま） */
window.SM = (function () {
  function box(title, sub, flat) {
    var d = document.createElement("details"); d.className = "more" + (flat ? " flat" : "");
    d.innerHTML = "<summary><span>" + title + (sub ? "<small>" + sub + "</small>" : "") + '</span></summary><div class="in"></div>';
    return d;
  }
  // 要素の並び（a から b まで、同じ親の兄弟）をまとめて折りたたむ
  function wrapRange(a, b, title, sub, flat) {
    if (!a || !b || a.parentNode !== b.parentNode) return null;
    var d = box(title, sub, flat), inn = d.querySelector(".in");
    a.parentNode.insertBefore(d, a);
    var n = a;
    while (n) { var nx = n.nextSibling; inn.appendChild(n); if (n === b) break; n = nx; }
    return d;
  }
  // 入力欄（id）を label ごと折りたたみへ移す。before の手前に置く
  function moveFields(ids, before, title, sub) {
    var d = box(title, sub, true), row = document.createElement("div"); row.className = "row"; row.style.flexWrap = "wrap";
    d.querySelector(".in").appendChild(row);
    ids.forEach(function (id) { var el = document.getElementById(id); if (!el) return; var l = el.closest("label") || el; row.appendChild(l); });
    before.parentNode.insertBefore(d, before);
    return d;
  }
  return { box: box, wrapRange: wrapRange, moveFields: moveFields };
})();
