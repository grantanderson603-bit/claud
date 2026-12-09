(function () {
  "use strict";

  var DEFAULT_TIP = 15;

  var billInput = document.getElementById("bill");
  var billWrap = billInput.parentElement;
  var billError = document.getElementById("bill-error");
  var tipButtons = Array.prototype.slice.call(document.querySelectorAll(".tip"));
  var customWrap = document.getElementById("custom-wrap");
  var customInput = document.getElementById("custom");
  var peopleInput = document.getElementById("people");
  var peopleLabel = document.getElementById("people-label");
  var minusBtn = document.getElementById("minus");
  var plusBtn = document.getElementById("plus");
  var resetBtn = document.getElementById("reset");

  var out = {
    tipPP: document.getElementById("tip-pp"),
    totalPP: document.getElementById("total-pp"),
    bill: document.getElementById("sum-bill"),
    rate: document.getElementById("sum-rate"),
    tip: document.getElementById("sum-tip"),
    total: document.getElementById("sum-total")
  };

  var money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  var mode = String(DEFAULT_TIP); // "10" | "15" | "20" | "custom"

  function num(value) {
    var n = parseFloat(value);
    return isFinite(n) ? n : 0;
  }

  function currentRate() {
    if (mode === "custom") return Math.max(0, num(customInput.value));
    return num(mode);
  }

  function currentPeople() {
    var n = Math.floor(num(peopleInput.value));
    return n >= 1 ? n : 1;
  }

  function update() {
    var rawBill = num(billInput.value);
    var invalid = billInput.value !== "" && rawBill < 0;
    billWrap.classList.toggle("is-invalid", invalid);
    billError.hidden = !invalid;

    var bill = invalid ? 0 : rawBill;
    var rate = currentRate();
    var people = currentPeople();

    var tip = bill * rate / 100;
    var total = bill + tip;

    out.tipPP.textContent = money.format(tip / people);
    out.totalPP.textContent = money.format(total / people);
    out.bill.textContent = money.format(bill);
    out.rate.textContent = String(Math.round(rate * 100) / 100);
    out.tip.textContent = money.format(tip);
    out.total.textContent = money.format(total);

    peopleLabel.textContent = people === 1 ? "person" : "people";
    minusBtn.disabled = people <= 1;
    resetBtn.disabled = billInput.value === "" && mode === String(DEFAULT_TIP) &&
      customInput.value === "" && people === 1;
  }

  function selectTip(value) {
    mode = value;
    tipButtons.forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.tip === value));
    });
    customWrap.hidden = value !== "custom";
    if (value === "custom") customInput.focus();
    update();
  }

  function setPeople(n) {
    peopleInput.value = Math.max(1, n);
    update();
  }

  tipButtons.forEach(function (b) {
    b.addEventListener("click", function () { selectTip(b.dataset.tip); });
  });

  billInput.addEventListener("input", update);
  customInput.addEventListener("input", update);
  peopleInput.addEventListener("input", update);
  peopleInput.addEventListener("blur", function () { peopleInput.value = currentPeople(); update(); });

  minusBtn.addEventListener("click", function () { setPeople(currentPeople() - 1); });
  plusBtn.addEventListener("click", function () { setPeople(currentPeople() + 1); });

  resetBtn.addEventListener("click", function () {
    billInput.value = "";
    customInput.value = "";
    peopleInput.value = 1;
    selectTip(String(DEFAULT_TIP));
    billInput.focus();
  });

  update();
})();
