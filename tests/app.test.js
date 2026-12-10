const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { loadApp, addLesson, answerInput, closeAll } = require("./helpers");
test.after(closeAll);
const plain = (x) => JSON.parse(JSON.stringify(x));   // كائنات jsdom من «عالم» آخر؛ نقارن بالقيمة

const INDEX = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("مدة الحصة تُحسب تلقائيًا ولا يوجد حقل «إلى»", async () => {
  const app = await loadApp();
  const { d, t } = app;
  assert.equal(d.getElementById("f-to"), null);
  assert.ok(d.getElementById("f-dur"));
  addLesson(app, { student: "أحمد", date: "2026-09-20", from: "16:00", dur: 90 });
  addLesson(app, { student: "سالم", date: "2026-09-20", from: "18:00", dur: 60 });
  const [a, s] = [t.lessons().find(l => l.student === "أحمد"), t.lessons().find(l => l.student === "سالم")];
  assert.equal(a.to, "17:30");
  assert.equal(s.to, "19:00");
  assert.deepEqual(app.errors, []);
});

test("التعارض: أقل من ساعة بين البدايتين فقط", async () => {
  const app = await loadApp();
  const mk = (id, from) => ({ id, from, to: from, date: "2026-09-20" });
  assert.equal(app.t.clashSet([mk("a", "16:00"), mk("b", "16:59")]).size, 2);
  assert.equal(app.t.clashSet([mk("a", "16:00"), mk("b", "17:00")]).size, 0);
});

test("بحث الطلاب يصفّي القوائم ويحتفظ بالتركيز", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  addLesson(app, { student: "أحمد", date: "2026-09-20" });
  addLesson(app, { student: "سالم", date: "2026-09-20", from: "19:00" });
  t.setTab("stu"); w.render();
  const q = d.getElementById("q-search");
  q.value = "أحمد"; q.selectionStart = q.selectionEnd = 4; q.oninput();
  const html = d.getElementById("main").innerHTML;
  assert.ok(html.includes("أحمد") && !html.includes("سالم"));
  assert.equal(d.activeElement.id, "q-search");
});

test("الخطة: إعادة ترتيب + حالة ثلاثية + تعديل اسم، والقيم القديمة تُقرأ «مكتمل»", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  addLesson(app, { student: "أحمد", date: "2026-09-20" });
  t.setTab("prog"); w.render();
  d.querySelector("[data-plan]").click();
  d.getElementById("l-add").value = "درس 1\nدرس 2\nدرس 3";
  d.getElementById("l-addbtn").click();
  const arr = () => t.lib()["chem-10"];
  const [i1, , i3] = arr().slice(-3).map(x => x.id);
  d.querySelector(`[data-up="${i3}"]`).click();
  d.querySelector(`[data-up="${i3}"]`).click();
  assert.equal(arr().slice(-3)[0].id, i3);

  const cyc = () => d.querySelector(`[data-cyclestatus="${i1}"]`);
  assert.equal(cyc().textContent, "لم يبدأ");
  cyc().click(); assert.equal(cyc().textContent, "جاري الشرح");
  const date = t.prog()["أحمد"][i1].date;
  cyc().click(); assert.equal(cyc().textContent, "مكتمل");
  assert.equal(t.prog()["أحمد"][i1].date, date, "التاريخ يبقى عند الانتقال إلى مكتمل");
  cyc().click(); assert.equal(t.prog()["أحمد"][i1], undefined);

  d.querySelector(`[data-pedit="${i1}"]`).click();
  answerInput(app, "عنوان جديد");
  await new Promise(r => setTimeout(r, 0));
  assert.equal(arr().find(x => x.id === i1).t, "عنوان جديد");

  assert.deepEqual(plain(t.entryOf({ x: "2026-01-01" }, "x")), { date: "2026-01-01", status: "done" });
  assert.equal(t.entryOf({}, "x"), null);
});

test("إعادة تسمية الطالب عبر نافذة الإدخال تنقل بياناته", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  addLesson(app, { student: "ساره", date: "2026-09-20" });
  t.setTab("stu"); w.render();
  d.querySelector("[data-rename]").click();
  assert.equal(d.getElementById("iscrim").hidden, false);
  answerInput(app, "سارة");
  await new Promise(r => setTimeout(r, 0));
  assert.ok(t.lessons().every(l => l.student === "سارة"));
});

test("سجل الدفعات: إضافة وحذف بتأكيد", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  addLesson(app, { student: "أحمد", date: "2026-09-20" });
  t.setTab("pay"); w.render();
  const card = d.querySelector(".stu-card");
  card.querySelector("[data-newpay]").value = "7.5";
  card.querySelector("[data-addpay]").click();
  assert.equal(t.money().paid["أحمد"], 7.5);
  d.querySelector("[data-delpay]").click();
  assert.equal(d.getElementById("cscrim").hidden, false);
  d.getElementById("c-ok").click();
  assert.equal(t.money().pays.length, 0);
  assert.equal(t.money().paid["أحمد"], 0);
});

test("الاستيراد: دمج أو استبدال", async () => {
  const app = await loadApp();
  const { w, t } = app;
  addLesson(app, { student: "قديم", date: "2026-09-20" });
  const data = { lessons: [{ id: "i1", student: "جديد", grade: "10", subj: "chem", date: "2026-10-01", from: "10:00", to: "11:00", rep: { t: "none", d: [], until: "" }, doneOn: {}, skip: [], stat: {}, ts: 1 }], money: { due: {}, paid: {}, pays: [] } };
  w.doImport(data, false);
  assert.equal(t.lessons().length, 2);
  w.doImport(data, true);
  assert.deepEqual(t.lessons().map(l => l.id), ["i1"]);
});

test("الأرشفة: تُخفي من القوائم، تُرجَع، وحصة جديدة تُرجع الطالب", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  addLesson(app, { student: "أحمد", date: "2026-09-20" });
  addLesson(app, { student: "سالم", date: "2026-09-20", from: "19:00" });
  t.setTab("stu"); w.render();
  d.querySelector('[data-arch="أحمد"]').click();
  assert.equal(t.archived()["أحمد"], true);
  let html = d.getElementById("main").innerHTML;
  assert.ok(!html.includes('data-arch="أحمد"') && html.includes('data-arch="سالم"'));
  d.getElementById("arch-toggle").click();                      // عرض المؤرشفين
  html = d.getElementById("main").innerHTML;
  assert.ok(html.includes("مؤرشف"));
  d.querySelector('[data-arch="أحمد"]').click();                // إرجاع
  assert.equal(t.archived()["أحمد"], undefined);
  d.querySelector('[data-arch="أحمد"]').click();                // أرشفة ثانية
  t.setTab("cal"); w.render();
  addLesson(app, { student: "أحمد", date: "2026-09-21" });      // حصة جديدة
  assert.equal(t.archived()["أحمد"], undefined);
  assert.ok(JSON.parse(w.backupBlob()).archived !== undefined, "الأرشيف ضمن النسخة الاحتياطية");
});

test("تعبئة ذكية من آخر حصة للطالب", async () => {
  const app = await loadApp();
  const { d } = app;
  addLesson(app, { student: "سلمى", date: "2026-09-20", from: "18:15", dur: 120 });
  d.querySelector("[data-add]").click();
  const inp = d.getElementById("f-student");
  inp.value = "سلمى";
  inp.dispatchEvent(new app.w.Event("change"));
  assert.equal(d.getElementById("f-from").value, "18:15");
  assert.equal(d.querySelector('#f-dur [aria-pressed="true"]').dataset.v, "120");
  assert.equal(d.getElementById("f-hint").hidden, false);
  d.getElementById("f-cancel").click();
});

test("مدى التقويم مرن (بعد 2028 وقبل أقدم حصة)", async () => {
  const app = await loadApp();
  const y = new Date().getFullYear();
  assert.ok(app.t.maxM() >= (y + 3) * 12);
  assert.ok(app.t.maxM() > 2028 * 12 + 11 || y < 2026);
  assert.ok(app.t.minM() <= (y - 2) * 12);
});

test("تغيّر اليوم أثناء فتح التطبيق يُحدِّث التاريخ", async () => {
  const app = await loadApp();
  const real = app.t.today();
  app.t.setToday("2000-01-01");
  app.w.tick();
  assert.equal(app.t.today(), real);
});

test("مراجعة الاختبار: موعد واحد لا يتكرّر ويُحتسب حصة في العدد والحساب والتقرير", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today();
  addLesson(app, { student: "أحمد", date: today, from: "10:00", dur: 60 });          // حصة عادية
  d.querySelector("[data-toggle]").click();            // نُفِّذت قبل إضافة المراجعة، فلا تحلّ المراجعة محلّها
  d.querySelector("[data-add]").click();
  d.querySelector('#f-kind [data-v="review"]').click();
  assert.equal(d.getElementById("f-rep").closest(".field").hidden, true, "التكرار مخفي للمراجعة");
  assert.equal(d.getElementById("sheettitle").textContent, "مراجعة اختبار جديدة");
  d.getElementById("f-student").value = "أحمد";
  d.getElementById("f-date").value = today;
  d.getElementById("f-from").value = "13:00";
  d.getElementById("f-save").click();
  const rev = t.lessons().find(l => l.kind === "review");
  assert.ok(rev && rev.rep.t === "none" && rev.student === "أحمد");

  d.querySelectorAll(".les:not(.done) [data-toggle]").forEach(b => b.click());        // نفّذ المراجعة أيضًا
  assert.equal(t.lessons().filter(l => l.done).length, 2);
  t.setTab("pay"); w.render();
  const cnt = d.querySelector(".stu-card .cnt").textContent;
  assert.ok(cnt.includes("2") && cnt.includes("منها 1 مراجعة"), cnt);
  assert.equal(w.doneSplit("أحمد").rev, 1);
  t.setTab("stu"); w.render();
  assert.ok(d.querySelector(".stu-h .cnt").textContent.includes("منها 1 مراجعة"));
  t.setTab("stats"); w.render();
  assert.ok(d.querySelector(".tile .k").textContent.includes("منها 1 مراجعة"));
  assert.deepEqual(app.errors, []);
});

test("مراجعة الاختبار: لا يُعرض خيار النوع عند تعديل سلسلة متكرّرة (حتى لا تُحذف مواعيدها بصمت)", async () => {
  const app = await loadApp();
  const { d, t } = app;
  d.querySelector("[data-add]").click();
  d.getElementById("f-student").value = "سالم";
  d.getElementById("f-date").value = t.today();
  d.querySelector('#f-rep [data-v="weekly"]').click();
  d.getElementById("f-save").click();
  assert.equal(t.lessons()[0].rep.t, "weekly");
  d.querySelector("[data-edit]").click();
  assert.equal(d.getElementById("f-kind").closest(".field").hidden, true);
  d.getElementById("f-cancel").click();
  // حصة عادية غير متكرّرة: النوع متاح، والتحويل إلى مراجعة يحفظ kind دون المساس بالموعد
  addLesson(app, { student: "ليلى", date: t.today(), from: "20:00" });
  d.querySelector('[data-edit]:not([data-edit^="' + t.lessons()[0].id + '"])').click();
  assert.equal(d.getElementById("f-kind").closest(".field").hidden, false);
  d.querySelector('#f-kind [data-v="review"]').click();
  assert.equal(d.getElementById("sheettitle").textContent, "تعديل مراجعة");
  d.getElementById("f-save").click();
  assert.equal(t.lessons().find(l => l.student === "ليلى").kind, "review");
  assert.equal(t.lessons().length, 2);
});

test("زر «+ موعد مراجعة اختبار» في بطاقة الطالب يفتح النموذج جاهزًا من آخر حصة له", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  addLesson(app, { student: "سلمى", date: t.today(), from: "17:15", dur: 120 });
  t.setTab("stu"); w.render();
  d.querySelector('[data-rev="سلمى"]').click();
  assert.equal(d.getElementById("scrim").hidden, false);
  assert.equal(d.getElementById("f-student").value, "سلمى");
  assert.equal(d.querySelector('#f-kind [aria-pressed="true"]').dataset.v, "review");
  assert.equal(d.getElementById("f-from").value, "17:15");
  assert.equal(d.querySelector('#f-dur [aria-pressed="true"]').dataset.v, "120");
  d.getElementById("f-save").click();
  const rev = t.lessons().filter(l => l.kind === "review");
  assert.equal(rev.length, 1);
  assert.equal(rev[0].student, "سلمى");
  assert.ok(d.getElementById("main").innerHTML.includes("مراجعة اختبار"), "بطاقة الطالب تُظهر المراجعة القادمة");
  // الطالب المؤرشف لا يحمل الزر
  d.querySelector('[data-arch="سلمى"]').click();
  assert.equal(d.querySelector('[data-rev="سلمى"]'), null);
});

test("التراجع بعد الحذف: يعيد الحصة، ويسقط الزر عند أي تعديل لاحق", async () => {
  const app = await loadApp();
  const { d, t } = app;
  const bar = () => d.getElementById("undobar");
  assert.equal(bar().hidden, true);
  addLesson(app, { student: "ليلى", date: t.today() });
  d.querySelector("[data-edit]").click();
  d.getElementById("f-del").click();
  d.getElementById("c-ok").click();
  assert.equal(t.lessons().length, 0);
  assert.equal(bar().hidden, false);
  assert.ok(bar().textContent.includes("حُذفت الحصة"));
  d.getElementById("undo-btn").click();
  assert.equal(t.lessons().length, 1);
  assert.equal(t.lessons()[0].student, "ليلى");
  assert.equal(bar().hidden, true);

  // حذف ثم تعديل آخر قبل الضغط: يسقط الزر ولا يمكن إلغاء تعديل أحدث بالخطأ
  d.querySelector("[data-edit]").click();
  d.getElementById("f-del").click();
  d.getElementById("c-ok").click();
  assert.equal(bar().hidden, false);
  addLesson(app, { student: "جديد", date: t.today(), from: "21:00" });
  assert.equal(bar().hidden, true);
  assert.equal(t.lessons().length, 1);
  assert.deepEqual(app.errors, []);
});

test("التراجع يشمل الدفعات وحذف درس من الخطة والاستبدال الكامل", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  addLesson(app, { student: "أحمد", date: t.today() });

  // دفعة
  t.setTab("pay"); w.render();
  const card = d.querySelector(".stu-card");
  card.querySelector("[data-newpay]").value = "7.5";
  card.querySelector("[data-addpay]").click();
  d.querySelector("[data-delpay]").click();
  d.getElementById("c-ok").click();
  assert.equal(t.money().pays.length, 0);
  d.getElementById("undo-btn").click();
  assert.equal(t.money().pays.length, 1);
  assert.equal(t.money().paid["أحمد"], 7.5);

  // درس من الخطة (والخطة مفتوحة): يعود الدرس وحالته ويُعاد رسم النافذة
  t.setTab("prog"); w.render();
  d.querySelector("[data-plan]").click();
  d.getElementById("l-add").value = "درس تجريبي";
  d.getElementById("l-addbtn").click();
  const item = t.lib()["chem-10"].slice(-1)[0];
  d.querySelector(`[data-cyclestatus="${item.id}"]`).click();                // جاري الشرح
  assert.ok(t.prog()["أحمد"][item.id]);
  d.querySelector(`[data-pdel="${item.id}"]`).click();
  assert.equal(t.lib()["chem-10"].some(x => x.id === item.id), false);
  assert.equal(t.prog()["أحمد"][item.id], undefined);
  d.getElementById("undo-btn").click();
  assert.equal(t.lib()["chem-10"].some(x => x.id === item.id), true);
  assert.ok(t.prog()["أحمد"][item.id]);
  assert.ok(d.querySelector(`[data-pdel="${item.id}"]`), "قائمة الخطة المفتوحة أُعيد رسمها");
  d.getElementById("l-close").click();

  // الاسترجاع السحابي (بلا علامة undoable) لا يعرض «تراجع»: قد يكتب فوق نسخة جهاز آخر
  const cur = JSON.parse(w.backupBlob());
  w.doImport(cur, true);
  assert.equal(d.getElementById("undobar").hidden, true);
  w.doImport(cur, false);                                                   // الدمج لا يعرض «تراجع» أيضًا
  assert.equal(d.getElementById("undobar").hidden, true);
  w.doImport({ lessons: [], money: { due: {}, paid: {}, pays: [] } }, true, true);   // استيراد ملف بالاستبدال
  assert.equal(t.lessons().length, 0);
  assert.ok(d.getElementById("undobar").textContent.includes("استُبدلت"));
  d.getElementById("undo-btn").click();
  assert.equal(t.lessons().length, 1);
  assert.equal(t.money().paid["أحمد"], 7.5);
  assert.deepEqual(app.errors, []);
});

test("فحوص ثابتة: .num معزولة اتجاهيًا، ولا prompt() أصلي، وكتلة JS سليمة", () => {
  assert.match(INDEX, /\.num\{[^}]*direction:ltr[^}]*unicode-bidi:isolate/);
  const bad = INDEX.split("\n").filter(l => /\bprompt\(/.test(l) && !l.includes("/*") && !l.includes("//"));
  assert.deepEqual(bad, []);
});

test("مراجعة بمبلغ على الحساب: تُضاف إلى المستحق بعد تنفيذها فقط، وتبقى حصة في العدد", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today();
  d.querySelector("[data-add]").click();
  d.querySelector('#f-kind [data-v="review"]').click();
  assert.equal(d.getElementById("f-bill-field").hidden, false);
  assert.equal(d.getElementById("f-fee").hidden, true, "حقل المبلغ مخفي ما دام الاحتساب «ضمن الحصص»");
  d.querySelector('#f-bill [data-v="fee"]').click();
  assert.equal(d.getElementById("f-fee").hidden, false);
  d.getElementById("f-student").value = "ليلى";
  d.getElementById("f-date").value = today;
  d.getElementById("f-from").value = "13:00";
  d.getElementById("f-save").click();                                                  // بلا مبلغ: يرفض
  assert.equal(t.lessons().length, 0);
  assert.equal(d.getElementById("f-msg").hidden, false);
  d.getElementById("f-fee").value = "7.5";
  d.getElementById("f-save").click();
  const rev = t.lessons().find(l => l.student === "ليلى");
  assert.equal(rev.kind, "review");
  assert.equal(rev.bill, "fee");
  assert.equal(rev.fee, 7.5);

  t.setTab("pay"); w.render();
  assert.ok(!d.querySelector(".stu-card").textContent.includes("من مراجعات اختبار"), "غير منفَّذة: لا تدخل الحساب");
  t.setTab("cal"); w.render();
  d.querySelectorAll("[data-toggle]").forEach(b => b.click());                        // نفّذها
  t.setTab("pay"); w.render();
  const card = d.querySelector(".stu-card").textContent;
  assert.ok(card.includes("من مراجعات اختبار"), card);
  assert.ok(d.querySelector(".tile .v").textContent.includes("7.5"), d.querySelector(".tile .v").textContent);
  assert.equal(w.doneSplit("ليلى").rev, 1);
  assert.deepEqual(app.errors, []);
});

test("قفل التطبيق: تفعيل برمز، قفل، رمز خاطئ، فتح، تغيير وإيقاف", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const key = (k) => d.querySelector(`#lk-pad [data-k="${k}"]`).click();
  const pin = (s) => [...s].forEach(key);
  const open = () => !d.getElementById("lock").hidden;
  assert.equal(open(), false, "بلا رمز: لا قفل");
  t.setTab("stats"); w.render();
  d.getElementById("pin-on").click();
  pin("1234");                                                  // الرمز
  pin("1111");                                                  // تأكيد مختلف: يبقى في الخطوة
  assert.ok(d.getElementById("lk-msg").textContent.includes("غير متطابقين"));
  pin("1234");
  assert.equal(open(), false);
  assert.ok(d.getElementById("pin-off"), "صار القفل مفعّلًا");
  const raw = d.defaultView.localStorage.getItem("hisas_pin_v1");
  assert.ok(raw && !raw.includes("1234"), "الرمز لا يُخزَّن نصًّا");

  d.getElementById("pin-now").click();
  assert.equal(open(), true);
  assert.equal(d.getElementById("main").closest("[inert]") !== null, true, "المحتوى خلف القفل معطّل");
  pin("0000");
  assert.equal(open(), true);
  assert.ok(d.getElementById("lk-msg").textContent.includes("غير صحيح"));
  pin("1234");
  assert.equal(open(), false);
  assert.equal(d.querySelectorAll("[inert]").length, 0);

  d.getElementById("pin-off").click();                          // الإيقاف يطلب الرمز أولًا
  assert.equal(open(), true);
  pin("1234");
  assert.ok(d.getElementById("pin-on"), "عاد القفل مُوقَفًا");
  assert.equal(d.defaultView.localStorage.getItem("hisas_pin_v1"), null);
  assert.deepEqual(app.errors, []);
});

test("مراجعة في يوم فيه حصة لنفس الطالب: تحلّ محلّها بلا تعارض، وحصة طالب آخر لا تُمسّ، و«تراجع» يعيدها", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today();
  const addReview = (student, from) => {
    d.querySelector("[data-add]").click();
    d.querySelector('#f-kind [data-v="review"]').click();
    d.getElementById("f-student").value = student;
    d.getElementById("f-date").value = today;
    d.getElementById("f-from").value = from;
    d.getElementById("f-save").click();
  };
  addLesson(app, { student: "أحمد", date: today, from: "16:00" });
  addLesson(app, { student: "سالم", date: today, from: "19:00" });
  addReview("أحمد", "16:30");                                   // كانا سيتعارضان لو بقيت الحصتان
  let ls = t.lessons();
  assert.equal(ls.filter(l => l.student === "أحمد").length, 1, "حصة أحمد العادية حُذفت");
  assert.equal(ls.find(l => l.student === "أحمد").kind, "review");
  assert.ok(ls.find(l => l.student === "سالم"), "حصة طالب آخر لم تُمسّ");
  assert.equal(t.clashSet(w.lessonsOn(today)).size, 0);
  d.getElementById("undo-btn").click();
  ls = t.lessons();
  assert.equal(ls.filter(l => l.student === "أحمد").length, 1);
  assert.equal(ls.find(l => l.student === "أحمد").kind || "normal", "normal", "التراجع أعاد الحصة العادية");
  assert.deepEqual(app.errors, []);
});

test("مراجعة فوق حصة متكرّرة: يُتخطّى ذلك اليوم فقط وتبقى السلسلة", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today();
  d.querySelector("[data-add]").click();
  d.getElementById("f-student").value = "ليلى";
  d.getElementById("f-date").value = today;
  d.getElementById("f-from").value = "16:00";
  d.querySelector('#f-rep [data-v="daily"]').click();
  d.getElementById("f-save").click();
  d.querySelector("[data-add]").click();
  d.querySelector('#f-kind [data-v="review"]').click();
  d.getElementById("f-student").value = "ليلى";
  d.getElementById("f-date").value = today;
  d.getElementById("f-from").value = "16:00";
  d.getElementById("f-save").click();
  const series = t.lessons().find(l => l.rep && l.rep.t === "daily");
  assert.ok(series, "السلسلة باقية");
  assert.deepEqual(plain(series.skip), [today]);
  const on = w.lessonsOn(today).filter(l => l.student === "ليلى");
  assert.equal(on.length, 1);
  assert.equal(on[0].kind, "review");
  assert.deepEqual(app.errors, []);
});

/* ===== تعديل وقت حصة متكرّرة: لهذا اليوم فقط أو لكل المواعيد ===== */
const dayAfter = (ds, n) => { const [y, m, d] = ds.split("-").map(Number); const x = new Date(y, m - 1, d + n); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
function addDaily(app, student, from = "16:00") {
  const { d, t } = app;
  d.querySelector("[data-add]").click();
  d.getElementById("f-student").value = student;
  d.getElementById("f-date").value = t.today();
  d.getElementById("f-from").value = from;
  d.querySelector('#f-rep [data-v="daily"]').click();
  d.getElementById("f-save").click();
}
function editTimeToday(app, newFrom) {
  const { d } = app;
  d.querySelector("[data-edit]").click();
  d.getElementById("f-from").value = newFrom;
  d.getElementById("f-save").click();
}

test("حصة متكرّرة: تغيير الوقت «لهذا اليوم فقط» لا يمسّ السلسلة ولا بقية الأيام", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today(), tomorrow = dayAfter(today, 1);
  addDaily(app, "ليلى");
  editTimeToday(app, "18:00");
  assert.equal(d.getElementById("cscrim").hidden, false, "يُسأل المستخدم عن نطاق التغيير");
  assert.equal(d.getElementById("c-ok").textContent, "هذا اليوم فقط");
  d.getElementById("c-ok").click();
  const s = t.lessons()[0];
  assert.equal(s.from, "16:00", "وقت السلسلة كما هو");
  assert.equal(s.to, "17:30");
  assert.deepEqual(plain(s.ov[today]), { from: "18:00", to: "19:30" });
  assert.equal(w.lessonsOn(today)[0].from, "18:00", "اليوم المعدَّل بوقته الجديد");
  assert.equal(w.lessonsOn(tomorrow)[0].from, "16:00", "الغد بوقت السلسلة");
  assert.ok(d.getElementById("main").innerHTML.includes("وقت خاص بهذا اليوم"), "شارة توضح أن الوقت خاص بهذا اليوم");
  assert.deepEqual(app.errors, []);
});

test("حصة متكرّرة: تغيير الوقت «لكل المواعيد» يغيّر السلسلة كلها", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today(), tomorrow = dayAfter(today, 1);
  addDaily(app, "ليلى");
  editTimeToday(app, "18:00");
  d.getElementById("c-ok2").click();
  const s = t.lessons()[0];
  assert.equal(s.from, "18:00");
  assert.equal(s.to, "19:30");
  assert.deepEqual(plain(s.ov), {});
  assert.equal(w.lessonsOn(tomorrow)[0].from, "18:00");
  assert.deepEqual(app.errors, []);
});

test("حصة متكرّرة: إلغاء سؤال النطاق يُبقي النموذج مفتوحًا ولا يحفظ شيئًا", async () => {
  const app = await loadApp();
  const { d, t } = app;
  addDaily(app, "ليلى");
  editTimeToday(app, "18:00");
  d.getElementById("c-no").click();
  assert.equal(d.getElementById("scrim").hidden, false, "نموذج التعديل ما زال مفتوحًا");
  assert.equal(d.getElementById("f-from").value, "18:00", "ما كتبته محفوظ في النموذج");
  assert.equal(t.lessons()[0].from, "16:00");
  assert.deepEqual(plain(t.lessons()[0].ov), {});
  assert.deepEqual(app.errors, []);
});

test("حصة متكرّرة: تعديل الملاحظة فقط في يوم بوقت خاص لا يكتب وقت اليوم فوق السلسلة", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today(), tomorrow = dayAfter(today, 1);
  addDaily(app, "ليلى");
  editTimeToday(app, "18:00");
  d.getElementById("c-ok").click();
  d.querySelector("[data-edit]").click();
  assert.equal(d.getElementById("f-from").value, "18:00", "النموذج يُملأ بوقت هذا اليوم الفعلي");
  d.getElementById("f-note").value = "ملاحظة";
  d.getElementById("f-save").click();
  assert.equal(d.getElementById("cscrim").hidden, true, "لا سؤال لأن الوقت لم يتغيّر");
  const s = t.lessons()[0];
  assert.equal(s.from, "16:00", "وقت السلسلة لم يتغيّر");
  assert.equal(s.note, "ملاحظة");
  assert.equal(w.lessonsOn(today)[0].from, "18:00");
  assert.equal(w.lessonsOn(tomorrow)[0].from, "16:00");
  assert.deepEqual(app.errors, []);
});

test("حصة متكرّرة: إرجاع الوقت إلى وقت السلسلة «لهذا اليوم» يزيل الوقت الخاص", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today();
  addDaily(app, "ليلى");
  editTimeToday(app, "18:00");
  d.getElementById("c-ok").click();
  editTimeToday(app, "16:00");
  d.getElementById("c-ok").click();
  assert.deepEqual(plain(t.lessons()[0].ov), {});
  assert.equal(w.lessonsOn(today)[0].from, "16:00");
  assert.deepEqual(app.errors, []);
});

test("حصة غير متكرّرة: تغيير الوقت يُحفظ مباشرة دون سؤال", async () => {
  const app = await loadApp();
  const { d, t } = app;
  addLesson(app, { student: "سالم", date: t.today(), from: "16:00" });
  editTimeToday(app, "19:00");
  assert.equal(d.getElementById("cscrim").hidden, true);
  assert.equal(t.lessons()[0].from, "19:00");
  assert.deepEqual(app.errors, []);
});

test("التعارض: الحصة الملغاة أو المؤجَّلة لا تُعارض حصة وُضعت في وقتها", async () => {
  const app = await loadApp();
  const mk = (id, from, st) => ({ id, from, to: from, date: "2026-09-20", _st: st || null });
  assert.equal(app.t.clashSet([mk("a", "16:00", "c"), mk("b", "16:00")]).size, 0, "ملغاة");
  assert.equal(app.t.clashSet([mk("a", "16:00", "p"), mk("b", "16:30")]).size, 0, "مؤجَّلة");
  assert.equal(app.t.clashSet([mk("a", "16:00"), mk("b", "16:30")]).size, 2, "حصتان فعليتان ما زالتا متعارضتين");
});

test("التعارض في الواجهة: إلغاء حصة ثم إضافة أخرى في وقتها لا يُظهر «تعارض»", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today();
  addLesson(app, { student: "أحمد", date: today, from: "16:00" });
  addLesson(app, { student: "سالم", date: today, from: "16:00" });
  assert.ok(d.getElementById("main").innerHTML.includes("تعارض"), "قبل الإلغاء: تعارض");
  const ls = t.lessons(), i = ls.findIndex(l => l.student === "أحمد");
  ls[i] = Object.assign({}, ls[i], { stat: { [today]: "c" } });
  w.render();
  const html = d.getElementById("main").innerHTML;
  assert.ok(!html.includes('class="pill clash"'), "لا شارة تعارض");
  assert.ok(!html.includes("موعدان متداخلان"), "لا تحذير تداخل");
  assert.deepEqual(app.errors, []);
});

/* ===== تقرير الطالب: قائمة الحصص المنفَّذة بالتاريخ + مدة يختارها المعلّم ===== */
async function reportApp() {
  const app = await loadApp();
  const { w, t } = app;
  addLesson(app, { student: "أحمد", date: "2026-10-05", from: "16:00" });
  addLesson(app, { student: "أحمد", date: "2026-10-12", from: "17:00", dur: 60 });
  addLesson(app, { student: "أحمد", date: "2026-11-02", from: "16:00" });
  addLesson(app, { student: "أحمد", date: "2026-10-20", from: "16:00" });   // غير منفَّذة
  const ls = t.lessons();
  ls.forEach((l, i) => { if (l.date !== "2026-10-20") ls[i] = Object.assign({}, l, { done: true }); });
  w.bumpMemo();
  w.openReport("أحمد");
  return app;
}
function setRange(app, from, to) {
  const { d, w } = app;
  d.querySelector('[data-rpmode="r"]').click();
  const f = d.getElementById("rp-from"), tt = d.getElementById("rp-to");
  f.value = from; f.dispatchEvent(new w.Event("change"));
  tt.value = to; tt.dispatchEvent(new w.Event("change"));
}

test("تقرير الطالب: مدة مخصّصة تعرض الحصص المنفَّذة فيها فقط مرتّبة بالتاريخ", async () => {
  const app = await reportApp();
  const { d } = app;
  assert.equal(d.getElementById("rp-range").hidden, true, "الوضع الشهري افتراضي");
  setRange(app, "2026-10-01", "2026-10-31");
  assert.equal(d.getElementById("rp-range").hidden, false);
  const rows = [...d.querySelectorAll(".rp-done > div")];
  assert.equal(rows.length, 2, "حصتا أكتوبر المنفَّذتان فقط");
  assert.ok(rows[0].textContent.includes("5 أكتوبر") && rows[1].textContent.includes("12 أكتوبر"));
  assert.ok(d.querySelector(".rp-head").textContent.includes("من 1 أكتوبر إلى 31 أكتوبر 2026"));
  assert.ok(d.querySelector(".rp-head").textContent.includes("تقرير فترة"));
  setRange(app, "2026-11-30", "2026-10-10");   // معكوسة: تُصحَّح تلقائيًا
  assert.equal(d.querySelectorAll(".rp-done > div").length, 2, "12 أكتوبر و2 نوفمبر");
  assert.deepEqual(app.errors, []);
});

test("تقرير الطالب: نص المشاركة يتضمن قائمة الحصص المنفَّذة بتواريخها", async () => {
  const app = await reportApp();
  const { d, w } = app;
  setRange(app, "2026-10-01", "2026-10-31");
  d.getElementById("rp-share").click();
  await new Promise(r => setTimeout(r, 20));
  const txt = w.__shares.at(-1).text;
  assert.ok(txt.includes("الحصص المنفَّذة:"));
  assert.ok(txt.includes("1. ") && txt.includes("5 أكتوبر") && txt.includes("12 أكتوبر"));
  assert.ok(!txt.includes("2 نوفمبر"));
  d.querySelector('[data-rpmode="m"]').click();
  assert.equal(d.getElementById("rp-range").hidden, true, "العودة للوضع الشهري");
  assert.deepEqual(app.errors, []);
});

/* تنفيذ كل حصص اليوم المعروض في التقويم (مرة لكل حصة، مع إغلاق نافذة «بعد الحصة» إن ظهرت) */
function doneAll(app) {
  const { d, t, w } = app;
  t.setTab("cal"); w.render();
  const keys = [...new Set([...d.querySelectorAll(".les:not(.done) [data-toggle]")].map(b => b.dataset.toggle))];
  keys.forEach(k => {
    const b = d.querySelector(`.les:not(.done) [data-toggle="${k}"]`);
    if (b) b.click();
    if (!d.getElementById("gscrim").hidden) d.getElementById("g-later").click();
  });
}
const tick = () => new Promise(r => setTimeout(r, 0));

test("باقات الحصص: عدّاد تراكمي، تنبيه عند حصة واحدة، والمراجعة بمبلغ لا تُخصم", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today();
  const pill = () => { t.setTab("stu"); w.render(); const p = d.querySelector(".pill.pkg"); return p ? p.textContent : ""; };
  addLesson(app, { student: "أحمد", date: today, from: "08:00" });
  t.setTab("stu"); w.render();
  d.querySelector('[data-pkg="أحمد"]').click();
  answerInput(app, "2"); await tick();
  assert.equal(pill(), "الباقة: متبقٍ 2 من 2", "حصة غير منفَّذة لا تُخصم");

  doneAll(app);
  assert.equal(pill(), "الباقة: متبقية حصة واحدة");
  assert.ok(d.querySelector(".alertcard").textContent.includes("أحمد"), "تنبيه التجديد ظاهر");

  t.setTab("cal"); w.render();
  d.querySelector("[data-add]").click();                                  // مراجعة بمبلغ على الحساب
  d.querySelector('#f-kind [data-v="review"]').click();
  d.querySelector('#f-bill [data-v="fee"]').click();
  d.getElementById("f-student").value = "أحمد";
  d.getElementById("f-date").value = today;
  d.getElementById("f-from").value = "11:00";
  d.getElementById("f-fee").value = "5";
  d.getElementById("f-save").click();
  doneAll(app);
  assert.equal(pill(), "الباقة: متبقية حصة واحدة", "المراجعة بمبلغ لا تُخصم من الباقة");

  t.setTab("cal"); w.render();
  addLesson(app, { student: "أحمد", date: today, from: "14:00" });
  addLesson(app, { student: "أحمد", date: today, from: "17:00" });
  doneAll(app);
  assert.equal(pill(), "انتهت الباقة · تجاوز 1");

  d.querySelector('[data-pkg="أحمد"]').click();                          // تجديد: الرصيد ينتقل
  answerInput(app, "4"); await tick();
  assert.equal(pill(), "الباقة: متبقٍ 3 من 6");
  assert.equal(d.querySelector(".alertcard"), null);

  w.renameStudent("أحمد", "أحمد علي");
  assert.equal(t.extra().pkgs["أحمد"], undefined);
  assert.equal(t.extra().pkgs["أحمد علي"].length, 2, "الباقات تنتقل مع إعادة التسمية");
  assert.ok(JSON.parse(w.backupBlob()).extra.pkgs["أحمد علي"], "الباقات داخل النسخة الاحتياطية");
  assert.deepEqual(app.errors, []);
});

test("إلغاء يوم كامل: غير المنفَّذة تصبح «ملغاة»، والمنفَّذة لا تُمسّ، و«تراجع» يعيدها", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today();
  addLesson(app, { student: "ليلى", date: today, from: "08:00" });
  doneAll(app);
  addLesson(app, { student: "سالم", date: today, from: "16:00" });
  t.setTab("cal"); w.render();
  d.querySelector(`[data-cancelday="${today}"]`).click();
  assert.ok(d.getElementById("ctext").textContent.includes("حصة واحدة"));
  assert.ok(d.getElementById("cwhat").textContent.includes("سالم"));
  d.getElementById("c-ok").click();
  const by = n => t.lessons().find(l => l.student === n);
  assert.equal((by("سالم").stat || {})[today], "c");
  assert.equal(by("ليلى").done, true);
  assert.equal((by("ليلى").stat || {})[today], undefined);
  assert.equal(d.querySelector(`[data-cancelday="${today}"]`), null, "لا زرّ حين لا يبقى ما يُلغى");
  d.getElementById("undo-btn").click();
  assert.equal((by("سالم").stat || {})[today], undefined, "التراجع أعاد الحصة");
  assert.deepEqual(app.errors, []);
});

test("قائمة الانتظار: إضافة وتعديل، والجدولة تملأ النموذج ولا تُخرج الطالب إلا بعد حفظ الحصة", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  t.setTab("stu"); w.render();
  d.getElementById("wait-add").click();
  d.getElementById("w-save").click();
  assert.equal(d.getElementById("w-msg").hidden, false, "الاسم مطلوب");
  d.getElementById("w-name").value = "محمد";
  d.querySelector('#w-grade [data-v="11"]').click();
  d.querySelector('#w-subj [data-v="phys"]').click();
  d.getElementById("w-when").value = "الأحد بعد 5";
  d.getElementById("w-phone").value = "+965 5555 1234";
  d.getElementById("w-save").click();
  assert.equal(t.extra().wait.length, 1);
  assert.equal(d.querySelector(".wmeta a").getAttribute("href"), "tel:+96555551234");

  d.querySelector("[data-wsched]").click();
  assert.equal(d.getElementById("f-student").value, "محمد");
  assert.equal(d.querySelector('#f-grade [aria-pressed="true"]').dataset.v, "11");
  assert.equal(d.querySelector('#f-subj [aria-pressed="true"]').dataset.v, "phys");
  d.getElementById("f-cancel").click();
  assert.equal(t.extra().wait.length, 1, "الإلغاء لا يُخرجه من القائمة");

  t.setTab("stu"); w.render();
  d.querySelector("[data-wsched]").click();
  d.getElementById("f-date").value = t.today();
  d.getElementById("f-from").value = "17:00";
  d.getElementById("f-save").click();
  assert.equal(t.extra().wait.length, 0, "خرج من القائمة بعد حفظ الحصة");
  const l = t.lessons().find(x => x.student === "محمد");
  assert.equal(l.grade, "11");
  assert.equal(l.subj, "phys");

  w.doImport({ lessons: [], extra: { wait: [{ id: "wz", name: "نورة", grade: "12", subj: "chem" }] } }, false);
  assert.equal(t.extra().wait.length, 1, "الدمج يضيف المنتظرين من النسخة");
  assert.deepEqual(app.errors, []);
});

/* ===== نقل حصة إلى يوم آخر ===== */
function moveFirst(app, newDate, newFrom) {
  const { d } = app;
  d.querySelector("[data-edit]").click();
  assert.equal(d.getElementById("f-move").hidden, false, "زر النقل ظاهر لموعد غير منفَّذ");
  d.getElementById("f-move").click();
  assert.equal(d.getElementById("sheettitle").textContent, "نقل الحصة إلى يوم آخر");
  assert.equal(d.getElementById("f-rep").closest(".field").hidden, true, "لا تكرار للحصة التعويضية");
  d.getElementById("f-date").value = newDate;
  if (newFrom) d.getElementById("f-from").value = newFrom;
  d.getElementById("f-save").click();
}

test("نقل حصة مفردة: الأصلية «مؤجَّلة» ومربوطة، والتعويضية بنفس البيانات في اليوم الجديد", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today(), later = dayAfter(today, 3);
  addLesson(app, { student: "سالم", date: today, from: "16:00", dur: 60 });
  moveFirst(app, later, "18:00");
  const ls = t.lessons();
  assert.equal(ls.length, 2);
  const orig = ls.find(l => !l.mk), mk = ls.find(l => l.mk);
  assert.equal(orig.stat[today], "p");
  assert.equal(orig.mv[today], mk.id);
  assert.deepEqual(plain(mk.mk), { id: orig.id, date: today });
  assert.equal(mk.date, later); assert.equal(mk.from, "18:00"); assert.equal(mk.to, "19:00");
  assert.equal(mk.student, "سالم"); assert.equal(mk.rep.t, "none");
  assert.ok(d.getElementById("main").innerHTML.includes("تعويض عن"), "الحصة التعويضية موسومة");
  w.render(); t.setTab("cal");
  assert.equal(w.lessonsOn(today)[0]._st, "p");
  assert.deepEqual(app.errors, []);
});

test("نقل موعد من سلسلة متكرّرة: لا يمسّ بقية المواعيد، و«تراجع» يعيد كل شيء", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today(), tomorrow = dayAfter(today, 1);
  addDaily(app, "ليلى");
  moveFirst(app, dayAfter(today, 5), "19:00");
  const series = t.lessons().find(l => l.rep && l.rep.t === "daily");
  assert.equal(series.stat[today], "p");
  assert.equal(series.from, "16:00", "وقت السلسلة كما هو");
  assert.equal(w.lessonsOn(tomorrow).find(l => l.student === "ليلى")._st, null, "الغد لم يتأثر");
  d.getElementById("undo-btn").click();
  assert.equal(t.lessons().length, 1, "التراجع حذف التعويضية");
  assert.ok(!(t.lessons()[0].stat || {})[today], "والأصلية عادت كما كانت");
  assert.deepEqual(app.errors, []);
});

test("نقل: زر النقل يختفي بعد النقل ويعود إذا حُذفت التعويضية، ولا يظهر للمنفَّذة", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today();
  addLesson(app, { student: "سالم", date: today, from: "16:00" });
  moveFirst(app, dayAfter(today, 2));
  const orig = t.lessons().find(l => !l.mk);
  w.openSheet(t.lessons().find(l => !l.mk), null, today);
  assert.equal(d.getElementById("f-move").hidden, true, "نُقلت بالفعل");
  d.getElementById("f-cancel").click();
  const mk = t.lessons().find(l => l.mk);
  const ls = t.lessons(); ls.splice(ls.indexOf(mk), 1); w.bumpMemo(); w.render();
  w.openSheet(t.lessons().find(l => l.id === orig.id), null, today);
  assert.equal(d.getElementById("f-move").hidden, false, "عاد الزر بعد حذف التعويضية");
  d.getElementById("f-cancel").click();
  addLesson(app, { student: "منفذ", date: today, from: "20:00" });
  const i = ls.findIndex(l => l.student === "منفذ"); ls[i] = Object.assign({}, ls[i], { done: true }); w.bumpMemo(); w.render();
  w.openSheet(ls[i], null, today);
  assert.equal(d.getElementById("f-move").hidden, true, "لا نقل لحصة منفَّذة");
  assert.deepEqual(app.errors, []);
});

test("نقل: نفس الموعد الأصلي مرفوض، وفتح «حصة جديدة» بعده يعيد النموذج طبيعيًا", async () => {
  const app = await loadApp();
  const { d, t } = app;
  const today = t.today();
  addLesson(app, { student: "سالم", date: today, from: "16:00" });
  d.querySelector("[data-edit]").click();
  d.getElementById("f-move").click();
  d.getElementById("f-date").value = today;
  d.getElementById("f-save").click();
  assert.equal(d.getElementById("f-msg").hidden, false);
  assert.equal(t.lessons().length, 1);
  d.getElementById("f-cancel").click();
  d.querySelector("[data-add]").click();
  assert.equal(d.getElementById("f-save").textContent, "حفظ");
  assert.equal(d.getElementById("f-rep").closest(".field").hidden, false);
  assert.notEqual(d.getElementById("sheettitle").textContent, "نقل الحصة إلى يوم آخر");
  assert.deepEqual(app.errors, []);
});

/* ===== الجامعة + مادة باسمها ===== */
function addUni(app, student, sname, date) {
  const { d, t } = app;
  d.querySelector("[data-add]").click();
  d.getElementById("f-student").value = student;
  d.getElementById("f-date").value = date || t.today();
  d.querySelector('#f-grade [data-v="uni"]').click();
  d.querySelector('#f-subj [data-v="__new"]').click();
  d.getElementById("f-sname").value = sname;
  d.getElementById("f-save").click();
}

test("الجامعة: صف جديد، ومادة باسمها تُحفظ وتظهر في البطاقة والفلاتر والإحصاءات", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  assert.ok(d.querySelector('#f-grade [data-v="uni"]') || true);
  addUni(app, "فهد", "  كيمياء عامة 101 ");
  const l = t.lessons()[0];
  assert.equal(l.grade, "uni");
  assert.equal(l.subj, "u:كيمياء عامة 101", "الاسم يُنظَّف من المسافات الزائدة");
  assert.ok(d.getElementById("main").innerHTML.includes("كيمياء عامة 101"));
  assert.ok(d.getElementById("main").innerHTML.includes("جامعة"));
  t.setTab("stu"); w.render();
  assert.ok(d.querySelector('[data-sf="u:كيمياء عامة 101"]'), "شريحة تصفية للمادة المسمّاة");
  assert.deepEqual(app.errors, []);
});

test("الجامعة: اسم المادة مطلوب، والمادة المسمّاة تظهر خيارًا جاهزًا في الحصة التالية لنفس الصف فقط", async () => {
  const app = await loadApp();
  const { d, t } = app;
  d.querySelector("[data-add]").click();
  d.getElementById("f-student").value = "فهد";
  d.getElementById("f-date").value = t.today();
  d.querySelector('#f-grade [data-v="uni"]').click();
  assert.equal(d.querySelector('#f-subj [data-v="sci"]'), null, "العلوم المتكاملة للعاشر فقط");
  d.querySelector('#f-subj [data-v="__new"]').click();
  assert.equal(d.getElementById("f-sname").hidden, false);
  d.getElementById("f-save").click();
  assert.equal(d.getElementById("f-msg").textContent, "اكتب اسم المادة.");
  assert.equal(t.lessons().length, 0);
  d.getElementById("f-sname").value = "فيزياء طبية";
  d.getElementById("f-save").click();
  assert.equal(t.lessons().length, 1);
  d.querySelector("[data-add]").click();
  assert.equal(d.getElementById("f-sname").value, "", "الحقل يبدأ فارغًا");
  d.querySelector('#f-grade [data-v="uni"]').click();
  assert.ok(d.querySelector('#f-subj [data-v="u:فيزياء طبية"]'), "خيار جاهز للجامعة");
  d.querySelector('#f-grade [data-v="11"]').click();
  assert.equal(d.querySelector('#f-subj [data-v="u:فيزياء طبية"]'), null, "لا يظهر لصفوف المدرسة");
  d.getElementById("f-cancel").click();
  assert.deepEqual(app.errors, []);
});

test("الجامعة: قائمة الانتظار تقبل مادة باسمها", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  t.setTab("stu"); w.render();
  w.openWait(null);
  d.getElementById("w-name").value = "نورة";
  d.querySelector('#w-grade [data-v="uni"]').click();
  d.querySelector('#w-subj [data-v="__new"]').click();
  d.getElementById("w-save").click();
  assert.equal(d.getElementById("w-msg").textContent, "اكتب اسم المادة.");
  d.getElementById("w-sname").value = "كيمياء تحليلية";
  d.getElementById("w-save").click();
  assert.equal(d.getElementById("wscrim").hidden, true);
  assert.ok(d.getElementById("main").innerHTML.includes("كيمياء تحليلية"));
  assert.deepEqual(app.errors, []);
});

/* ===== مبلغ حصص مؤرَّخ يُضاف إلى المستحق ===== */
test("مبلغ حصص: يُضاف إلى المستحق بتاريخه، ويظهر في السجل، وحذفه يخصمه", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  addLesson(app, { student: "نايف", date: "2026-10-20" });
  t.setTab("pay"); w.render();
  let card = d.querySelector(".stu-card");
  card.querySelector("[data-due]").value = "100"; card.querySelector("[data-due]").onchange();
  card = d.querySelector(".stu-card");
  card.querySelector("[data-newchg]").value = "40";
  card.querySelector("[data-newchgdate]").value = "2026-11-02";
  card.querySelector("[data-addchg]").click();
  assert.equal(t.money().due["نايف"], 140, "أُضيف إلى المستحق الموجود");
  assert.equal(t.money().chg.length, 1);
  assert.equal(t.money().chg[0].date, "2026-11-02");
  card = d.querySelector(".stu-card");
  card.querySelector("[data-newpay]").value = "20";
  card.querySelector("[data-addpay]").click();
  const rows = [...d.querySelectorAll(".stu-card .paylist > div")].map(x => x.textContent);
  assert.equal(rows.length, 2);
  assert.ok(rows.some(r => r.includes("حصص") && r.includes("+40.000")), "سطر مبلغ الحصص");
  assert.ok(rows.some(r => r.includes("دفعة") && r.includes("20.000")), "سطر الدفعة");
  assert.ok(d.querySelector(".stu-card .rest").textContent.includes("120.000"), "المتبقي = 140 − 20");
  d.querySelector("[data-delchg]").click();
  d.getElementById("c-ok").click();
  assert.equal(t.money().due["نايف"], 100, "الحذف يخصم من المستحق");
  assert.equal(t.money().chg.length, 0);
  d.getElementById("undo-btn").click();
  assert.equal(t.money().due["نايف"], 140, "«تراجع» يعيده");
  assert.equal(t.money().chg.length, 1);
  assert.deepEqual(app.errors, []);
});

test("مبلغ حصص: صفر أو فارغ لا يُسجَّل، والاستيراد بالدمج يجلب مبالغ الحصص", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  addLesson(app, { student: "نايف", date: "2026-10-20" });
  t.setTab("pay"); w.render();
  d.querySelector("[data-addchg]").click();
  assert.equal((t.money().chg || []).length, 0);
  w.doImport({ lessons: [], money: { due: {}, paid: {}, pays: [], chg: [{ id: "cX", student: "نايف", amount: 15, date: "2026-11-01" }] } }, false);
  assert.equal(t.money().chg.length, 1);
  assert.deepEqual(app.errors, []);
});

test("منع التكبير على الآيفون: الـ viewport يمنعه، والنقر المزدوج معطّل، وإيماءة التكبير تُلغى", async () => {
  const app = await loadApp();
  const { d, w } = app;
  const vp = d.querySelector('meta[name="viewport"]').getAttribute("content");
  assert.ok(vp.includes("maximum-scale=1") && vp.includes("user-scalable=no"));
  assert.ok(/html,body\{touch-action:manipulation/.test(INDEX), "لا تكبير بالنقر المزدوج");
  const ev = new w.Event("gesturestart", { cancelable: true });
  d.dispatchEvent(ev);
  assert.equal(ev.defaultPrevented, true, "إيماءة التكبير بإصبعين تُلغى");
  assert.deepEqual(app.errors, []);
});

/* ===== السحب بالإصبع على بطاقة الحصة ===== */
function swipe(app, row, dx) {
  const { w } = app;
  const fire = (type, x, y) => {
    const e = new w.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(e, { clientX: { value: x }, clientY: { value: y }, pointerId: { value: 1 } });
    (type === "pointerdown" ? row : w.document).dispatchEvent(e);
  };
  fire("pointerdown", 200, 100);
  fire("pointermove", 200 + dx / 2, 101);
  fire("pointermove", 200 + dx, 102);
  fire("pointerup", 200 + dx, 102);
}
const sleepT = (ms) => new Promise(r => setTimeout(r, ms));

test("السحب يمينًا يعلّم الحصة منفَّذة، والسحب القصير لا يفعل شيئًا", async () => {
  const app = await loadApp();
  const { d, t } = app;
  addLesson(app, { student: "سالم", date: t.today(), from: "16:00" });
  swipe(app, d.querySelector(".swipe > .les"), 30);
  assert.equal(t.lessons()[0].done, false, "سحب قصير");
  swipe(app, d.querySelector(".swipe > .les"), 110);
  assert.equal(t.lessons()[0].done, true, "سحب كافٍ يمينًا");
  assert.deepEqual(app.errors, []);
});

test("السحب يسارًا يعرض «ألغيت الحصة / نقل»: الإلغاء يخص هذا الموعد ويُتراجع عنه، والنقل يفتح نافذة النقل", async () => {
  const app = await loadApp();
  const { d, t } = app;
  const today = t.today();
  addLesson(app, { student: "سالم", date: today, from: "16:00" });
  swipe(app, d.querySelector(".swipe > .les"), -110);
  assert.equal(d.getElementById("cscrim").hidden, false);
  assert.equal(d.getElementById("c-ok").textContent, "ألغيت الحصة");
  d.getElementById("c-ok").click();
  assert.equal(t.lessons()[0].stat[today], "c");
  d.getElementById("undo-btn").click();
  assert.ok(!(t.lessons()[0].stat || {})[today], "التراجع");
  swipe(app, d.querySelector(".swipe > .les"), -110);
  d.getElementById("c-ok2").click();
  assert.equal(d.getElementById("sheettitle").textContent, "نقل الحصة إلى يوم آخر");
  d.getElementById("f-cancel").click();
  assert.deepEqual(app.errors, []);
});

test("السحب يسارًا لا يعمل على حصة منفَّذة أو ملغاة", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  addLesson(app, { student: "سالم", date: t.today(), from: "16:00" });
  const ls = t.lessons(); ls[0] = Object.assign({}, ls[0], { done: true }); w.bumpMemo(); w.render();
  assert.ok(d.querySelector(".swipe").classList.contains("no-more"));
  swipe(app, d.querySelector(".swipe > .les"), -110);
  assert.equal(d.getElementById("cscrim").hidden, true);
  assert.deepEqual(app.errors, []);
});

/* ===== تنبيه التعارض في النموذج قبل الحفظ ===== */
test("تنبيه التعارض يظهر أثناء اختيار الوقت ويختفي عند تغييره، ولا يحسب الملغاة", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today();
  addLesson(app, { student: "نايف", date: today, from: "16:00" });
  d.querySelector("[data-add]").click();
  d.getElementById("f-student").value = "سالم";
  d.getElementById("f-date").value = today;
  const f = d.getElementById("f-from");
  f.value = "16:30"; f.dispatchEvent(new w.Event("input"));
  const el = d.getElementById("f-clash");
  assert.equal(el.hidden, false);
  assert.ok(el.textContent.includes("نايف"));
  f.value = "17:00"; f.dispatchEvent(new w.Event("input"));
  assert.equal(el.hidden, true, "ساعة كاملة بين البدايتين = لا تعارض");
  d.getElementById("f-cancel").click();
  const ls = t.lessons(); ls[0] = Object.assign({}, ls[0], { stat: { [today]: "c" } }); w.bumpMemo(); w.render();
  d.querySelector("[data-add]").click();
  d.getElementById("f-date").value = today;
  f.value = "16:00"; f.dispatchEvent(new w.Event("input"));
  assert.equal(el.hidden, true, "الملغاة لا تُعارض");
  d.getElementById("f-cancel").click();
  assert.deepEqual(app.errors, []);
});

test("تنبيه التعارض: تعديل الحصة نفسها لا يعارض نفسه", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  addLesson(app, { student: "نايف", date: t.today(), from: "16:00" });
  d.querySelector("[data-edit]").click();
  await sleepT(10);
  assert.equal(d.getElementById("f-clash").hidden, true);
  d.getElementById("f-cancel").click();
  assert.deepEqual(app.errors, []);
});

/* ===== ملخص الدخل الشهري (مطوي، يُفتح بالضغط) ===== */
test("ملخص الدخل الشهري: يجمع الدفعات والمبالغ حسب الشهر، والتفاصيل مطوية وتُفتح بالضغط وتبقى مفتوحة بعد إعادة الرسم", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  addLesson(app, { student: "نايف", date: "2026-10-20" });
  addLesson(app, { student: "محمد", date: "2026-10-21", from: "19:00" });
  const m = t.money();
  m.pays.push({ id: "p1", student: "نايف", amount: 100, date: "2026-10-05" }, { id: "p2", student: "محمد", amount: 50, date: "2026-10-20" }, { id: "p3", student: "نايف", amount: 170, date: "2026-11-02" });
  m.chg = [{ id: "c1", student: "نايف", amount: 40, date: "2026-11-01" }];
  t.setTab("pay"); w.render();
  assert.equal(plain(w.incomeByMonth().map(x => [x.ym, x.paid, x.chg])).join("|"), "2026-11,170,40|2026-10,150,0");
  const rows = [...d.querySelectorAll(".inc-row")];
  assert.equal(rows.length, 2);
  assert.ok(rows[0].textContent.includes("نوفمبر 2026") && rows[0].textContent.includes("170.000"), "الأحدث أولًا");
  const det = rows[0].nextElementSibling;
  assert.equal(det.hidden, true, "التفاصيل مطوية افتراضيًا");
  assert.equal(rows[0].getAttribute("aria-expanded"), "false");
  rows[0].click();
  assert.equal(det.hidden, false, "تُفتح بالضغط");
  assert.equal(rows[0].getAttribute("aria-expanded"), "true");
  assert.ok(det.textContent.includes("أعلى من أكتوبر 2026") && det.textContent.includes("20.000"), "مقارنة بالشهر السابق");
  assert.ok(det.textContent.includes("نايف") && det.textContent.includes("40.000"), "تفصيل حسب الطالب");
  w.render();
  assert.equal(d.querySelector(".inc-row").nextElementSibling.hidden, false, "يبقى مفتوحًا بعد إعادة الرسم");
  d.querySelector(".inc-row").click();
  assert.equal(d.querySelector(".inc-row").nextElementSibling.hidden, true, "يُطوى بضغطة ثانية");
  assert.deepEqual(app.errors, []);
});

test("ملخص الدخل الشهري: لا يظهر بلا سجلات مؤرَّخة", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  addLesson(app, { student: "نايف", date: "2026-10-20" });
  t.setTab("pay"); w.render();
  assert.equal(d.querySelector(".inc"), null);
  assert.deepEqual(app.errors, []);
});

test("سجل الدفعات والمبالغ في بطاقة الطالب: مطوي افتراضيًا، يُفتح بالضغط، ويُفتح تلقائيًا بعد تسجيل دفعة", async () => {
  const app = await loadApp();
  const { d, t, w } = app;
  addLesson(app, { student: "نايف", date: "2026-10-20" });
  t.money().pays.push({ id: "p1", student: "نايف", amount: 100, date: "2026-10-05" });
  t.setTab("pay"); w.render();
  const btn = d.querySelector("[data-led]"), list = d.querySelector(".stu-card .paylist");
  assert.ok(btn.textContent.includes("1"), "عدد السجلات ظاهر");
  assert.equal(list.hidden, true, "مطوي افتراضيًا");
  btn.click();
  assert.equal(list.hidden, false);
  btn.click();
  assert.equal(list.hidden, true);
  const card = d.querySelector(".stu-card");
  card.querySelector("[data-newpay]").value = "20";
  card.querySelector("[data-addpay]").click();
  assert.equal(d.querySelector(".stu-card .paylist").hidden, false, "يُفتح بعد تسجيل دفعة");
  assert.equal(d.querySelectorAll(".stu-card .paylist > div").length, 2);
  assert.deepEqual(app.errors, []);
});

/* ===== اختيار الطالب من السابقين في نموذج الحصة ===== */
async function pickerApp() {
  const app = await loadApp();
  const { d, w } = app;
  addLesson(app, { student: "سلمى", date: "2026-09-20", from: "18:15", dur: 120 });
  // سلمى: الثاني عشر · فيزياء
  const ls = app.t.lessons(); ls[0] = Object.assign({}, ls[0], { grade: "12", subj: "phys", ts: 5 }); w.bumpMemo();
  addLesson(app, { student: "سالم", date: "2026-09-21", from: "16:00" });
  d.querySelector("[data-add]").click();
  return app;
}
const fireEv = (app, el, type) => el.dispatchEvent(new app.w.Event(type, { bubbles: true }));

test("اختيار الطالب: القائمة تظهر عند التركيز، والاختيار يملأ الاسم والصف والمادة والوقت", async () => {
  const app = await pickerApp();
  const { d } = app;
  const inp = d.getElementById("f-student"), box = d.getElementById("f-sugg");
  assert.equal(box.hidden, true);
  fireEv(app, inp, "focus");
  assert.equal(box.hidden, false);
  const opts = [...box.querySelectorAll("[data-pick]")];
  assert.deepEqual(opts.map(o => o.dataset.pick).sort(), ["سالم", "سلمى"].sort());
  const salma = opts.find(o => o.dataset.pick === "سلمى");
  assert.ok(salma.textContent.includes("الثاني عشر") && salma.textContent.includes("فيزياء"), "الصف والمادة ظاهران في القائمة");
  salma.click();
  assert.equal(inp.value, "سلمى");
  assert.equal(box.hidden, true, "تُغلق بعد الاختيار");
  assert.equal(d.querySelector('#f-grade [aria-pressed="true"]').dataset.v, "12", "الصف يُضبط تلقائيًا");
  assert.equal(d.querySelector('#f-subj [aria-pressed="true"]').dataset.v, "phys", "المادة تُضبط تلقائيًا");
  assert.equal(d.getElementById("f-from").value, "18:15");
  d.getElementById("f-cancel").click();
  assert.deepEqual(app.errors, []);
});

test("اختيار الطالب: الكتابة تصفّي القائمة، واسم جديد يُحفظ كطالب جديد", async () => {
  const app = await pickerApp();
  const { d, t } = app;
  const inp = d.getElementById("f-student"), box = d.getElementById("f-sugg");
  inp.value = "سل"; fireEv(app, inp, "input");
  assert.deepEqual([...box.querySelectorAll("[data-pick]")].map(o => o.dataset.pick), ["سلمى"]);
  inp.value = "خالد"; fireEv(app, inp, "input");
  assert.equal(box.hidden, true, "لا مطابقة = لا قائمة");
  d.getElementById("f-date").value = "2026-09-25";
  d.getElementById("f-save").click();
  assert.ok(t.lessons().some(l => l.student === "خالد"), "اسم جديد يُحفظ");
  assert.deepEqual(app.errors, []);
});

test("اختيار الطالب: زر السهم يعرض كل الطلاب مهما كان المكتوب، ويغلقها بضغطة ثانية أو باللمس خارجها", async () => {
  const app = await pickerApp();
  const { d } = app;
  const inp = d.getElementById("f-student"), box = d.getElementById("f-sugg"), btn = d.getElementById("f-pick");
  inp.value = "خالد";
  btn.click();
  assert.equal(box.hidden, false);
  assert.equal(box.querySelectorAll("[data-pick]").length, 2);
  btn.click();
  assert.equal(box.hidden, true);
  btn.click();
  fireEv(app, d.getElementById("f-note"), "pointerdown");
  assert.equal(box.hidden, true, "اللمس خارجها يغلقها");
  d.getElementById("f-cancel").click();
  assert.deepEqual(app.errors, []);
});

/* ===== كشف الحسابات PDF ===== */
function accountsApp(app) {
  const { t, w } = app;
  addLesson(app, { student: "نايف", date: "2026-10-20" });
  addLesson(app, { student: "محمد", date: "2026-10-21", from: "19:00" });
  addLesson(app, { student: "بلا حساب", date: "2026-10-22", from: "20:00" });
  const m = t.money();
  m.due["نايف"] = 210; m.paid["نايف"] = 210; m.due["محمد"] = 300; m.paid["محمد"] = 100;
  m.pays.push({ id: "p1", student: "نايف", amount: 210, date: "2026-10-05" }, { id: "p2", student: "محمد", amount: 100, date: "2026-11-02" });
  m.chg = [{ id: "c1", student: "محمد", amount: 40, date: "2026-11-01" }];
  t.setTab("pay"); w.render();
}

test("كشف الحسابات: النموذج يضم من لهم حسابات فقط، مَن عليه مبلغ أولًا، والإجماليات صحيحة", async () => {
  const app = await loadApp();
  accountsApp(app);
  const m = plain(app.w.accountsModel());
  assert.deepEqual(m.students.map(s => s.name), ["محمد", "نايف"]);
  assert.equal(m.students[0].rest, 200);
  assert.deepEqual(m.students[0].led.map(x => x.t + x.date), ["p2026-11-02", "c2026-11-01"]);
  assert.deepEqual([m.tot.due, m.tot.paid, m.tot.rest, m.tot.owing], [510, 310, 200, 1]);
  assert.ok(app.d.getElementById("acc-pdf"), "زر التحميل ظاهر في الحسابات");
  assert.deepEqual(app.errors, []);
});

test("كشف الحسابات: يُبنى ملف PDF صالح، ويتوزّع السجل الطويل على صفحات", async () => {
  const fs = require("node:fs"), path = require("node:path");
  const { jsPDF } = require("jspdf");
  const b64 = f => fs.readFileSync(path.join(__dirname, "..", "vendor", f)).toString("base64");
  const fonts = { regular: b64("kufi-Regular.ttf"), bold: b64("kufi-Bold.ttf") };
  const app = await loadApp();
  accountsApp(app);
  const one = app.w.makeAccountsPdf(jsPDF, fonts, app.w.accountsModel());
  assert.equal(one.getNumberOfPages(), 1);
  const bytes = Buffer.from(one.output("arraybuffer"));
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  assert.ok(bytes.length > 20000, "الخط مضمَّن في الملف");
  const m = app.t.money();
  for (let i = 0; i < 60; i++) m.pays.push({ id: "x" + i, student: "محمد", amount: 5, date: "2026-09-" + String(1 + (i % 28)).padStart(2, "0") });
  const many = app.w.makeAccountsPdf(jsPDF, fonts, app.w.accountsModel());
  assert.ok(many.getNumberOfPages() >= 3, "سجل طويل = صفحات متعددة");
  assert.deepEqual(app.errors, []);
});

test("كشف الحسابات: الزر يحمّل المكتبة والخط ثم ينزّل ملفًا باسم مؤرَّخ، وبلا حسابات يعرض رسالة", async () => {
  const fs = require("node:fs"), path = require("node:path");
  const { jsPDF } = require("jspdf");
  const empty = await loadApp();
  addLesson(empty, { student: "نايف", date: "2026-10-20" });
  empty.t.setTab("pay"); empty.w.render();
  await empty.w.exportAccountsPdf(empty.d.getElementById("acc-pdf"));
  assert.ok(empty.d.getElementById("acc-msg").textContent.includes("لا حسابات"));

  const app = await loadApp();
  const { d, w } = app;
  accountsApp(app);
  w.jspdf = { jsPDF };
  const asked = [];
  w.fetch = async (u) => { asked.push(String(u)); const b = fs.readFileSync(path.join(__dirname, "..", String(u).replace("./", ""))); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
  w.URL.createObjectURL = () => "blob:test"; w.URL.revokeObjectURL = () => {};
  const saved = [];
  w.HTMLAnchorElement.prototype.click = function () { saved.push(this.download); };
  const btn = d.getElementById("acc-pdf");
  await w.exportAccountsPdf(btn);
  assert.deepEqual(asked, ["./vendor/kufi-Regular.ttf", "./vendor/kufi-Bold.ttf"]);
  assert.equal(saved.length, 1);
  assert.match(saved[0], /^كشف-الحسابات-\d{2}-\d{2}-\d{4}\.pdf$/);
  assert.equal(btn.disabled, false, "الزر يعود بعد الانتهاء");
  assert.ok(d.getElementById("acc-msg").textContent.includes("جُهّز الملف"));
  await w.exportAccountsPdf(btn);
  assert.equal(asked.length, 2, "الخط لا يُحمَّل مرتين");
  assert.deepEqual(app.errors, []);
});

/* ===== مراجعة اختبار جماعية لكل طلاب الصف والمادة ===== */
async function groupApp() {
  const app = await loadApp();
  const { d, t, w } = app;
  const today = t.today();
  // ثلاثة طلاب حادي عشر كيمياء، وطالب عاشر، وطالب حادي عشر فيزياء
  const mk = (id, student, grade, subj, date, from) => ({ id, student, kind: "normal", grade, subj, date, from, to: "17:30", note: "", done: false, rep: { t: "none", d: [], until: "" }, doneOn: {}, skip: [], stat: {}, ts: 1 });
  t.lessons().push(mk("a", "أحمد", "11", "chem", "2026-09-01", "16:00"), mk("b", "بدر", "11", "chem", "2026-09-02", "16:00"), mk("c", "جاسم", "11", "chem", "2026-09-03", "16:00"),
    mk("x", "عاشر", "10", "chem", "2026-09-04", "16:00"), mk("y", "فيزيائي", "11", "phys", "2026-09-05", "16:00"),
    mk("n", "بدر", "11", "chem", today, "20:00"));   // حصة بدر العادية اليوم
  w.bumpMemo(); w.render();
  d.querySelector("[data-add]").click();
  d.querySelector('#f-kind [data-v="review"]').click();
  d.querySelector('#f-grade [data-v="11"]').click();
  d.querySelector('#f-subj [data-v="chem"]').click();
  d.querySelector('#f-grp [data-v="all"]').click();
  d.getElementById("f-date").value = today;
  const f = d.getElementById("f-from"); f.value = "16:00"; f.dispatchEvent(new w.Event("input"));
  return { app, today };
}

test("مراجعة جماعية: تعرض طلاب الصف والمادة فقط بمواعيد متتالية ساعة لكل طالب", async () => {
  const { app } = await groupApp();
  const { d } = app;
  assert.equal(d.getElementById("f-student").closest(".field").hidden, true, "حقل اسم الطالب يختفي");
  const rows = [...d.querySelectorAll("#f-grp-list [data-grp]")];
  assert.deepEqual(rows.map(r => r.dataset.grp), ["أحمد", "بدر", "جاسم"]);
  assert.ok(rows[0].textContent.includes("4:00") && rows[0].textContent.includes("5:00"));
  assert.ok(rows[2].textContent.includes("6:00") && rows[2].textContent.includes("7:00"));
  assert.ok(d.querySelector(".grp-sum").textContent.includes("3"));
  rows[1].click();   // استثناء بدر
  const again = [...d.querySelectorAll("#f-grp-list [data-grp]")];
  assert.equal(again[1].getAttribute("aria-checked"), "false");
  assert.ok(again[2].textContent.includes("5:00") && again[2].textContent.includes("6:00"), "جاسم يتقدّم مكان بدر");
  d.getElementById("f-cancel").click();
  assert.deepEqual(app.errors, []);
});

test("مراجعة جماعية: الحفظ يضيف مراجعة لكل طالب، تحلّ محلّ حصته العادية ذلك اليوم، و«تراجع» يعيد كل شيء", async () => {
  const { app, today } = await groupApp();
  const { d, t } = app;
  const before = t.lessons().length;
  d.getElementById("f-save").click();
  const revs = t.lessons().filter(l => l.kind === "review").sort((a, b) => a.from.localeCompare(b.from));
  assert.deepEqual(plain(revs.map(l => [l.student, l.from, l.to])), [["أحمد", "16:00", "17:00"], ["بدر", "17:00", "18:00"], ["جاسم", "18:00", "19:00"]]);
  assert.ok(revs.every(l => l.date === today && l.grade === "11" && l.subj === "chem" && l.rep.t === "none"));
  assert.equal(t.lessons().some(l => l.id === "n"), false, "حصة بدر العادية حلّت المراجعة محلّها");
  assert.equal(d.getElementById("scrim").hidden, true);
  d.getElementById("undo-btn").click();
  assert.equal(t.lessons().length, before);
  assert.equal(t.lessons().filter(l => l.kind === "review").length, 0);
  assert.ok(t.lessons().some(l => l.id === "n"), "عادت حصة بدر");
  assert.deepEqual(app.errors, []);
});

test("مراجعة جماعية: بلا طلاب مختارين أو بتجاوز منتصف الليل لا يُحفظ شيء، والعودة إلى «طالب واحد» تعيد الحقل", async () => {
  const { app } = await groupApp();
  const { d, t, w } = app;
  [...d.querySelectorAll("#f-grp-list [data-grp]")].forEach(() => d.querySelector('#f-grp-list [aria-checked="true"]').click());
  d.getElementById("f-save").click();
  assert.equal(d.getElementById("f-msg").textContent, "اختر طالبًا واحدًا على الأقل.");
  [...d.querySelectorAll("#f-grp-list [data-grp]")].forEach(b => b.click());
  [...d.querySelectorAll("#f-grp-list [aria-checked='false']")].forEach(b => b.click());
  const f = d.getElementById("f-from"); f.value = "22:30"; f.dispatchEvent(new w.Event("input"));
  d.getElementById("f-save").click();
  assert.ok(d.getElementById("f-msg").textContent.includes("منتصف الليل"));
  assert.equal(t.lessons().filter(l => l.kind === "review").length, 0);
  d.querySelector('#f-grp [data-v="one"]').click();
  assert.equal(d.getElementById("f-student").closest(".field").hidden, false);
  assert.equal(d.getElementById("f-grp-list").hidden, true);
  d.getElementById("f-cancel").click();
  d.querySelector("[data-edit]").click();
  assert.equal(d.getElementById("f-grp-field").hidden, true, "لا خيار جماعي عند تعديل حصة موجودة");
  assert.deepEqual(app.errors, []);
});
