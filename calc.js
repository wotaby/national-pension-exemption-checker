/* national-pension-exemption-checker calc.js (pure functions, no DOM) */
(function (root) {
  'use strict';
  var DEFAULTS = {
    premium: 17920,          // 令和8年度 国民年金保険料(月額)
    fullPension: 847300,     // 老齢基礎年金満額(年額)
    taxRate: 0.15,
    surcharge: 0
  };
  var RANK = { NONE: 0, QUARTER: 1, HALF: 2, THREE_QUARTER: 3, FULL: 4 };
  var RANK_NAME = ['NONE', 'QUARTER', 'HALF', 'THREE_QUARTER', 'FULL'];
  // 反映分子(/8)
  var RATIO_NUM = { PAID: 8, QUARTER: 7, HALF: 6, THREE_QUARTER: 5, FULL: 4, DEFERMENT: 0, UNPAID: 0 };
  // 月額保険料 = premium * 納付割合(/4)
  var PAY_QUARTERS = { PAID: 4, QUARTER: 3, HALF: 2, THREE_QUARTER: 1, FULL: 0, DEFERMENT: 0, UNPAID: 0 };
  var LABEL = {
    PAID: '全額納付', QUARTER: '4分の1免除', HALF: '半額免除', THREE_QUARTER: '4分の3免除',
    FULL: '全額免除', DEFERMENT: '納付猶予', UNPAID: '未納'
  };

  // 非負整数の a/b を四捨五入(ROUND_HALF_UP)。浮動小数誤差を避けて整数演算。
  function divRound(a, b) { return Math.floor((2 * a + b) / (2 * b)); }
  function round1(num, den) { return divRound(num * 10, den) / 10; }

  function calcSalaryIncome(salary, taxYear) {
    salary = Math.floor(Number(salary) || 0);
    if (salary <= 0) return 0;
    var d;
    if (taxYear === 'R8' && salary <= 2200000) d = 740000;
    else if (salary <= 1900000) d = 650000;
    else if (salary <= 3600000) d = Math.floor(salary * 3 / 10 + 80000);
    else if (salary <= 6600000) d = Math.floor(salary * 2 / 10 + 440000);
    else if (salary <= 8500000) d = Math.floor(salary / 10 + 1100000);
    else d = 1950000;
    return Math.max(0, salary - d);
  }

  function judgePerson(evalIncome, dep, depDed, socDed, isSpecial) {
    dep = dep || 0; depDed = depDed || 0; socDed = socDed || 0;
    var limits = {
      full: (dep + 1) * 350000 + 320000,
      q3: 880000 + depDed + socDed,
      half: 1280000 + depDed + socDed,
      q1: 1680000 + depDed + socDed
    };
    var r;
    if (isSpecial && evalIncome <= 1350000) r = 4;
    else if (evalIncome <= limits.full) r = 4;
    else if (evalIncome <= limits.q3) r = 3;
    else if (evalIncome <= limits.half) r = 2;
    else if (evalIncome <= limits.q1) r = 1;
    else r = 0;
    return { rank: r, type: RANK_NAME[r], limits: limits };
  }

  function evalPerson(p, taxYear) {
    p = p || {};
    var hasOverride = p.incomeOverride !== null && p.incomeOverride !== undefined && p.incomeOverride !== '' && !isNaN(Number(p.incomeOverride));
    var income = hasOverride ? Math.max(0, Math.floor(Number(p.incomeOverride))) : calcSalaryIncome(p.salary, taxYear);
    var evalIncome = p.unemployed ? 0 : income;
    var j = judgePerson(evalIncome, p.dep, p.depDed, p.soc, !!p.special);
    return { income: income, evalIncome: evalIncome, rank: j.rank, type: j.type, limits: j.limits };
  }

  function monthlyPremium(type, premium) {
    return divRound(premium * PAY_QUARTERS[type], 4);
  }

  function calc(input) {
    var o = {};
    var i = input || {};
    var taxYear = i.taxYear === 'R8' ? 'R8' : 'R7';
    var months = Math.min(480, Math.max(1, Math.floor(Number(i.months) || 12)));
    var premium = Number(i.premium) > 0 ? Math.floor(Number(i.premium)) : DEFAULTS.premium;
    var full = Number(i.fullPension) > 0 ? Math.floor(Number(i.fullPension)) : DEFAULTS.fullPension;
    var taxRate = (i.taxRate === undefined || i.taxRate === null || i.taxRate === '') ? DEFAULTS.taxRate : Math.min(0.55, Math.max(0, Number(i.taxRate)));
    var surcharge = Math.max(0, Math.floor(Number(i.surcharge) || 0));
    var age = Number(i.age);

    var self = evalPerson(i.self, taxYear);
    var spouse = i.hasSpouse ? evalPerson(i.spouse, taxYear) : null;
    var head = (i.selfIsHead === false) ? evalPerson(i.head, taxYear) : null;

    var rank = self.rank;
    if (spouse) rank = Math.min(rank, spouse.rank);
    if (head) rank = Math.min(rank, head.rank);
    var exemptType = RANK_NAME[rank];

    var deferEligible = age >= 20 && age < 50 && !i.isStudent;
    var deferApproved = deferEligible && self.rank === 4 && (!spouse || spouse.rank === 4);

    var effective = exemptType !== 'NONE' ? exemptType : (deferApproved ? 'DEFERMENT' : 'PAID');

    var paidPension = divRound(full * months, 480);
    var effPension = divRound(full * months * RATIO_NUM[effective], 8 * 480);
    var loss = paidPension - effPension;
    var monthly = monthlyPremium(effective, premium);
    var annualPremium = monthly * months;
    var saved = (premium - monthly) * months;

    var tsuinou = null;
    if (effective !== 'PAID') {
      var cost = (premium - monthly + surcharge) * months;
      var taxSaving = Math.round(cost * taxRate); // 非負数
      var net = cost - taxSaving;
      tsuinou = {
        cost: cost, taxSaving: taxSaving, net: net,
        breakevenGross: loss > 0 ? round1(cost, loss) : null,
        breakevenNet: loss > 0 ? round1(net, loss) : null
      };
    }

    // 7区分比較(全て同じ months で比較)
    var order = ['PAID', 'QUARTER', 'HALF', 'THREE_QUARTER', 'FULL', 'DEFERMENT', 'UNPAID'];
    var table = order.map(function (t) {
      var m = monthlyPremium(t, premium);
      return {
        type: t, label: LABEL[t], monthly: m, annual: m * months,
        pension: divRound(full * months * RATIO_NUM[t], 8 * 480),
        ratioNum: RATIO_NUM[t],
        qualifying: t !== 'UNPAID',                // 受給資格期間に算入
        disability: t !== 'UNPAID'                 // 障害・遺族年金の納付要件に算入
      };
    });

    o.taxYear = taxYear; o.months = months; o.premium = premium; o.fullPension = full;
    o.self = self; o.spouse = spouse; o.head = head;
    o.exemptType = exemptType; o.deferEligible = deferEligible; o.deferApproved = deferApproved;
    o.effectiveType = effective; o.label = LABEL[effective];
    o.monthlyPremium = monthly; o.annualPremium = annualPremium; o.savedPremium = saved;
    o.annualPaidPension = paidPension; o.annualEffectivePension = effPension; o.annualLossVsPaid = loss;
    o.tsuinou = tsuinou; o.table = table;
    // 警告
    o.warnings = [];
    if (i.selfIsHead === false && head && head.rank < 4 && self.rank === 4 && exemptType === 'NONE') {
      o.warnings.push(deferApproved ? 'HEAD_WALL_DEFER' : 'HEAD_WALL_NO_DEFER');
    }
    if (['QUARTER', 'HALF', 'THREE_QUARTER'].indexOf(effective) >= 0) o.warnings.push('PARTIAL_UNPAID');
    if (effective === 'PAID') o.warnings.push('NOT_ELIGIBLE');
    return o;
  }

  var api = { DEFAULTS: DEFAULTS, LABEL: LABEL, calcSalaryIncome: calcSalaryIncome, judgePerson: judgePerson,
              evalPerson: evalPerson, calc: calc, divRound: divRound };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PensionCalc = api;
})(typeof window !== 'undefined' ? window : this);
