import React, { useState, useEffect, useRef } from "react";
import { Check, Facebook, GraduationCap, Clock, MapPin, Users, Phone } from "lucide-react";
import { registerTraining, getTrainingSlots } from "../api.js";
import { T, inputStyle, sideLabel, backBtnStyle } from "../theme.js";
import { formatMnDate, money } from "../utils/format.js";

const COURSES = {
  menu: {
    label: "ТАНХИМД",
    title: "1 Өдрийн Меню сургалт",
    subtitle: "Нэг өдрийн BASIC меню сургалт",
    cardBlurb: "CUPPA-гийн цэсний жор, орц найрлагыг гараар дадлагажуулж сурна.",
    about: "CUPPA-гийн цэсний жор, орц найрлагыг гараар дадлагажуулж, өнгө өнгийн меню, смүүтийг мэргэжлийн орцоор хэрхэн хийхийг сурна.",
    price: 50000,
    duration: "Бямба, Ням 10:00–13:00 (2.5 цаг)",
    photos: [
      { src: "/training-hero-latte.jpg", alt: "Цэсний сургалтын өдөр", caption: "CUPPA-гийн цэсний жор, орц найрлагыг гараар дадлагажуулан сурна." },
      { src: "/training-hero-class.jpg", alt: "Ундааны дадлага сургалт", caption: "Өнгө өнгийн меню, смүүтийг мэргэжлийн орцоор хэрхэн хийхийг сурна." },
    ],
  },
  barista: {
    label: "СЕРТИФИКАТТАЙ",
    title: "7 Хоногийн Бариста сургалт",
    subtitle: '"BASIC BARISTA" гэрчилгээтэй сургалт',
    cardBlurb: "Монголын Баристагийн Холбооны гэрчилгээтэй, бүтэн жилийн гишүүнчлэлийн эрхтэй.",
    about: "Монголын Баристагийн Холбооны гэрчилгээтэй 7 хоногийн сургалт. Төгсөхөд Холбооны бүтэн жилийн гишүүнчлэлийн эрх олгоно.",
    curriculum: [
      "Кофены тухай мэдлэг, түүх, гарал үүсэл, боловсруулалт, ангилал",
      "Хэрхэн чанартай кофег сонгох, зөв хадгалах, нунтаглах",
      "Эспрессо, төгс эспрессо бэлтгэх технологи",
      "Эспрессо машины арчилгаа, машин дээр ажиллах дадал",
      "Сүү хөөрүүлэлт, латте, капучино, кофе аягалах суурь технологи",
      "Халуун хүйтэн кофег бэлтгэх технологи",
      "Бариста мэргэжлийн ажлын байрны онцлог, үйлчилгээний соёл, мэргэжлийн ёс зүй",
    ],
    price: 650000,
    duration: "7 хоног, Монголын баристагийн холбоо",
    photos: [
      { src: "/barista.jpg", alt: "Бариста сургалтын дадлага", caption: "Латте-арт, эспрессо бэлтгэх дадлага хийж буй сурагчид." },
      { src: "/baristaa.jpg", alt: "Бариста сургалтын дадлага", caption: "Мэргэжлийн багшийн удирдлаган дор дадлага хийх нь." },
    ],
  },
};

const VENUE_NAME = "Монголын баристагийн холбоо";

const BADGES = [
  { icon: GraduationCap, label: "Мастер багш" },
  { icon: Check, label: "Гэрчилгээтэй" },
  { icon: Clock, label: "Уян хатан хуваарь" },
  { icon: Users, label: "Бодит дадлага" },
];

const WEEKDAY_LABELS = ["Ням", "Даваа", "Мягмар", "Лхагва", "Пүрэв", "Баасан", "Бямба"];
function weekdayLabel(d) {
  return WEEKDAY_LABELS[d.getDay()];
}

function DateTile({ session, selected, onSelect }) {
  const d = new Date(session.training_date + "T00:00:00");
  const soldOut = session.remaining_seats === 0;
  return (
    <button type="button" data-training-date={session.training_date} aria-pressed={selected}
      disabled={soldOut} onClick={() => onSelect(session.training_date)}
      style={{
        minWidth: 88, padding: "11px 12px", borderRadius: 14, textAlign: "center",
        border: `1.5px solid ${selected ? T.cherry : T.line}`,
        background: selected ? T.cherry : T.card,
        cursor: soldOut ? "not-allowed" : "pointer",
        opacity: soldOut ? 0.5 : 1,
        fontFamily: "'Ubuntu', sans-serif",
        transition: "border-color .2s ease, background .2s ease",
      }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: selected ? "#fff" : T.inkSoft }}>{weekdayLabel(d)}</div>
      <div style={{ fontSize: 19, fontWeight: 700, margin: "2px 0", color: selected ? "#fff" : T.ink }}>{d.getDate()}.{d.getMonth() + 1}</div>
      <div style={{ fontSize: 11, fontWeight: 600, color: selected ? "#fff" : (soldOut ? T.inkSoft : T.moss) }}>
        {soldOut ? "Дүүрсэн" : `${session.remaining_seats} сул суудал`}
      </div>
    </button>
  );
}

function PageWash() {
  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: -1,
      background: `radial-gradient(1100px 600px at 18% -10%, rgba(184,134,46,.12), transparent 60%),
        radial-gradient(900px 500px at 100% 10%, rgba(72,88,58,.10), transparent 55%),
        linear-gradient(180deg, ${T.cream} 0%, #FBF8F2 35%, ${T.paper} 100%)`,
    }} />
  );
}

function CourseCard({ courseId, course, onSelect }) {
  const photo = course.photos[0];
  return (
    <div style={{
      background: T.card, border: `1px solid ${T.line}`, borderRadius: 20, overflow: "hidden",
      boxShadow: "0 14px 32px rgba(36,28,20,.1)", display: "flex", flexDirection: "column",
    }}>
      <div style={{ position: "relative", aspectRatio: "16 / 11", overflow: "hidden" }}>
        <img src={photo.src} alt={photo.alt} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        <span style={{
          position: "absolute", top: 12, left: 12, background: T.moss, color: "#fff",
          fontSize: 10.5, fontWeight: 700, letterSpacing: "0.04em", padding: "5px 10px", borderRadius: 999,
          fontFamily: "'Ubuntu', sans-serif",
        }}>{course.label}</span>
      </div>
      <div style={{ padding: "18px 20px 20px", display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
        <h3 style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 18, fontWeight: 700, color: T.ink, margin: 0 }}>{course.title}</h3>
        <p style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 13, color: T.inkSoft, lineHeight: 1.5, margin: 0, flex: 1 }}>{course.cardBlurb}</p>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: "'Ubuntu', sans-serif", fontSize: 12.5, color: T.inkSoft }}>
          <Clock size={13} color={T.moss} /> {course.duration}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
          <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 20, fontWeight: 700, color: T.ink }}>
            {money(course.price)} <span style={{ fontSize: 12.5, fontWeight: 500, color: T.inkSoft }}>/ 1 хүн</span>
          </div>
        </div>
        <button type="button" onClick={() => onSelect(courseId)} style={{
          background: T.cherry, color: "#fff", border: "none", borderRadius: 999, padding: "12px 20px",
          fontFamily: "'Ubuntu', sans-serif", fontWeight: 600, fontSize: 14, cursor: "pointer", marginTop: 6,
          boxShadow: "0 8px 20px rgba(122,46,46,.22)",
        }}>Өдрөө сонгох</button>
      </div>
    </div>
  );
}

export default function TrainingPage({ setView }) {
  const [phase, setPhase] = useState("overview"); // overview | booking | done
  const [courseId, setCourseId] = useState(null);
  const [form, setForm] = useState({ name: "", phone: "", date: "" });
  const [status, setStatus] = useState({ state: "idle", message: "" });
  const [sessions, setSessions] = useState([]);
  const [scheduleStatus, setScheduleStatus] = useState('loading');
  const [slideIndex, setSlideIndex] = useState(0);
  const bookingRequest = useRef(null);

  const course = courseId ? COURSES[courseId] : null;

  const enterBooking = (id) => {
    if (id !== courseId) { setSessions([]); setScheduleStatus('loading'); }
    setCourseId(id);
    setForm({ name: "", phone: "", date: "" });
    setStatus({ state: "idle", message: "" });
    setSlideIndex(0);
    setPhase("booking");
  };

  useEffect(() => {
    if (!course) return;
    const id = setInterval(() => setSlideIndex((i) => (i + 1) % course.photos.length), 4000);
    return () => clearInterval(id);
  }, [course]);

  useEffect(() => {
    if (!courseId) return;
    let cancelled = false;
    const refresh = () => getTrainingSlots(courseId).then((rows) => {
      if (cancelled) return;
      setSessions(rows);
      setScheduleStatus('ready');
      setForm(prev => ({ ...prev, date: rows.some(r => r.training_date === prev.date && r.remaining_seats > 0)
        ? prev.date : rows.find(r => r.remaining_seats > 0)?.training_date || '' }));
    }).catch(() => { if (!cancelled) setScheduleStatus('error'); });
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [courseId]);

  const selectedSession = sessions.find(r => r.training_date === form.date);
  const cannotSubmit = status.state === 'submitting' || scheduleStatus !== 'ready' || !(selectedSession?.remaining_seats > 0);
  const seatsLeft = selectedSession?.remaining_seats;

  const metaRows = course ? [
    { icon: Clock, label: "Хугацаа", value: course.duration },
    { icon: MapPin, label: "Байршил", value: VENUE_NAME },
    { icon: Phone, label: "Лавлах утас", value: "91997525" },
  ] : [];

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (cannotSubmit) return;
    if (!form.name.trim() || form.phone.trim().length !== 8 || !form.date) {
      setStatus({ state: "error", message: "Нэр, утасны дугаараа зөв бөглөнө үү." });
      return;
    }
    setStatus({ state: "submitting", message: "" });
    try {
      const key = JSON.stringify([form.name.trim(), form.phone.trim(), form.date, courseId]);
      if (bookingRequest.current?.key !== key) bookingRequest.current = { key, requestId: crypto.randomUUID() };
      await registerTraining({ name: form.name, phone: form.phone, trainingDate: form.date, trainingType: courseId, requestId: bookingRequest.current.requestId });
      setPhase("done");
    } catch (err) {
      setStatus({ state: "error", message: err.message || "Бүртгэхэд алдаа гарлаа." });
    }
  };

  if (phase === "done") {
    return (
      <div>
        <PageWash />
        <div style={{ maxWidth: 440, margin: "0 auto", padding: "90px 20px 110px", textAlign: "center" }}>
          <div style={{
            background: T.card, border: `1px solid ${T.line}`, borderRadius: 24, padding: "34px 28px",
            boxShadow: "0 14px 36px rgba(36,28,20,.1)",
          }}>
            <div style={{ width: 64, height: 64, borderRadius: "50%", background: T.moss, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 20px" }}>
              <Check size={30} color="#fff" />
            </div>
            <h1 style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 22, fontWeight: 700, color: T.ink, marginBottom: 10 }}>Бүртгэл амжилттай!</h1>
            <p style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 13.5, color: T.inkSoft, lineHeight: 1.6, marginBottom: 16 }}>
              Баярлалаа. Та бусдыгаа хүндэтгэн сонгосон өдрөө цагаа баримтлан ирээрэй. Танд амжилт хүсье!
            </p>
            <div style={{
              display: "flex", alignItems: "flex-start", gap: 8, textAlign: "left",
              background: T.cream, borderRadius: 12, padding: "12px 14px",
              fontFamily: "'Ubuntu', sans-serif", fontSize: 12.5, color: T.inkSoft, lineHeight: 1.5,
            }}>
              <span style={{ flexShrink: 0 }}>📍</span>
              <span>Сургалт болох хаяг: СБД-7р хороо, Улсын их дэлгүүрийн чанх хойно, 8-р байр, {VENUE_NAME}.</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (phase === "overview") {
    return (
      <div>
        <PageWash />
        <div style={{ maxWidth: 1180, margin: "0 auto", padding: "0 20px" }}>
          <div style={{ paddingTop: 44, paddingBottom: 30, textAlign: "center" }}>
            <div style={{ ...sideLabel, textAlign: "center", marginBottom: 12 }}>CUPPA</div>
            <h1 style={{
              fontFamily: "'Ubuntu', sans-serif", fontSize: 36, fontWeight: 700, color: T.ink, marginBottom: 14,
              display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
            }}>
              <GraduationCap size={30} color={T.cherry} /> Сургалт
            </h1>
            <p style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 15, color: T.inkSoft, lineHeight: 1.6, marginBottom: 20 }}>
              Танд тохирох сургалтаа сонгоорой
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 10 }}>
              {BADGES.map((b) => (
                <div key={b.label} style={{
                  display: "flex", alignItems: "center", gap: 6, background: T.cream, color: T.ink,
                  padding: "8px 14px", borderRadius: 999, fontFamily: "'Ubuntu', sans-serif", fontSize: 12.5, fontWeight: 600,
                }}>
                  <b.icon size={14} color={T.moss} /> {b.label}
                </div>
              ))}
            </div>
          </div>

          <div style={{
            display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 22,
            maxWidth: 820, margin: "0 auto", paddingBottom: 90,
          }}>
            {Object.entries(COURSES).map(([id, c]) => (
              <CourseCard key={id} courseId={id} course={c} onSelect={enterBooking} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageWash />
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "0 20px", position: "relative" }}>
      <div style={{ paddingTop: 30 }}>
        <button type="button" style={backBtnStyle} onClick={() => setPhase("overview")}>← Буцах</button>
      </div>
      <div style={{ paddingBottom: 10 }}>
        <div className="cuppa-training-hero-title" style={{ textAlign: "center", marginBottom: 34 }}>
          <h1 style={{
            fontFamily: "'Ubuntu', sans-serif", fontSize: 32, fontWeight: 700, color: T.ink, marginBottom: 14,
            display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
          }}>
            <GraduationCap size={28} color={T.cherry} /> {course.title}
          </h1>
          <p style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 15, color: T.inkSoft, lineHeight: 1.6 }}>
            {course.subtitle}
          </p>
        </div>

        <div style={{ maxWidth: 340, margin: "0 auto" }}>
          <div style={{
            position: "relative", aspectRatio: "1 / 1", borderRadius: 24, overflow: "hidden",
            boxShadow: "0 18px 40px rgba(36,28,20,.18)", border: `1px solid ${T.line}`,
          }}>
            {course.photos.map((p, i) => (
              <img key={p.src} src={p.src} alt={p.alt} className="cuppa-training-slide" style={{
                position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover",
                opacity: i === slideIndex ? 1 : 0,
              }} />
            ))}
          </div>
          <p style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 13.5, color: T.inkSoft, lineHeight: 1.6, marginTop: 14, textAlign: "center", minHeight: 42 }}>
            {course.photos[slideIndex].caption}
          </p>
          <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 6 }}>
            {course.photos.map((p, i) => (
              <button key={p.src} type="button" onClick={() => setSlideIndex(i)} aria-label={`${i + 1}-р зураг харах`} style={{
                width: i === slideIndex ? 20 : 8, height: 8, borderRadius: 999, border: "none", padding: 0, cursor: "pointer",
                background: i === slideIndex ? T.cherry : T.line, transition: "width .3s ease, background .3s ease",
              }} />
            ))}
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 460, margin: "0 auto", textAlign: "center", padding: "10px 0 100px" }}>
      <div style={{
        background: T.card, border: `1px solid ${T.line}`, borderRadius: 24, textAlign: "left",
        boxShadow: "0 16px 40px rgba(36,28,20,.08)", overflow: "hidden",
      }}>
        <div style={{ padding: "22px 24px 18px" }}>
          <p style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 13.5, color: T.inkSoft, lineHeight: 1.6, margin: "0 0 16px" }}>
            {course.about}
          </p>
          {course.curriculum && (
            <ul style={{ margin: "0 0 16px", padding: "0 0 0 18px", display: "flex", flexDirection: "column", gap: 6 }}>
              {course.curriculum.map((line) => (
                <li key={line} style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 12.5, color: T.inkSoft, lineHeight: 1.5 }}>{line}</li>
              ))}
            </ul>
          )}
          {metaRows.map((c) => (
            <div key={c.label} style={{ display: "flex", alignItems: "center", gap: 12, padding: "7px 0" }}>
              <c.icon size={16} color={T.moss} style={{ flexShrink: 0 }} />
              <span style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 13, color: T.inkSoft, flexShrink: 0 }}>{c.label}:</span>
              <span style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 13, fontWeight: 600, color: T.ink }}>{c.value}</span>
            </div>
          ))}
        </div>

        <div style={{
          borderTop: `1px solid ${T.line}`, padding: "16px 24px",
          display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10,
        }}>
          <div>
            <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 11.5, color: T.inkSoft, marginBottom: 2 }}>Сургалтын төлбөр</div>
            <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 24, fontWeight: 700, color: T.ink }}>
              {money(course.price)} <span style={{ fontSize: 13, fontWeight: 500, color: T.inkSoft }}>/ 1 хүн</span>
            </div>
          </div>
          {seatsLeft != null && (
            <div style={{
              display: "flex", alignItems: "center", gap: 6, fontFamily: "'Ubuntu', sans-serif",
              fontSize: 12.5, fontWeight: 600, color: seatsLeft <= 3 ? T.cherry : T.moss,
            }}>
              <Users size={14} /> {seatsLeft} сул суудал
            </div>
          )}
        </div>

        <div style={{ borderTop: `1px solid ${T.line}`, padding: "18px 24px 20px" }}>
          <div style={sideLabel}>Хуваарь</div>
          {sessions.length > 0 ? (
            <>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                {sessions.map((session) => (
                  <DateTile key={session.training_date} session={session} selected={form.date === session.training_date}
                    onSelect={(date) => setForm((f) => ({ ...f, date }))} />
                ))}
              </div>
              {selectedSession && (
                <p style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 12.5, color: T.inkSoft, marginTop: 10, marginBottom: 0 }}>
                  Сонгосон өдөр: {formatMnDate(new Date(form.date + "T00:00:00"))} ({weekdayLabel(new Date(form.date + "T00:00:00"))})
                </p>
              )}
            </>
          ) : (
            <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 13, color: T.inkSoft }}>
              {scheduleStatus === 'loading' ? 'Хуваарь ачаалж байна…' : scheduleStatus === 'error' ? 'Хуваарь ачаалж чадсангүй. Дахин оролдоно уу.' : 'Одоогоор сургалтын өдөр зарлагдаагүй байна.'}
            </div>
          )}
          {scheduleStatus === 'error' && sessions.length > 0 && <div role="alert">Хуваарь шинэчилж чадсангүй. Түр хүлээгээд дахин оролдоно уу.</div>}
        </div>

        <form onSubmit={handleSubmit} style={{
          borderTop: `1px solid ${T.line}`, background: T.cream, padding: 26,
          display: "flex", flexDirection: "column", gap: 14,
        }}>
          <div style={{ fontFamily: "'Ubuntu', sans-serif", fontSize: 17, fontWeight: 700, color: T.ink, marginBottom: 4 }}>Сургалтанд бүртгүүлэх</div>
          <input required placeholder="Нэр" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={inputStyle} />
          <input required placeholder="Утасны дугаар" inputMode="numeric" value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 8) })} style={inputStyle} />
          <button type="submit" disabled={cannotSubmit} style={{
            background: T.cherry, color: "#fff", border: "none", borderRadius: 999, padding: "13px 26px",
            fontFamily: "'Ubuntu', sans-serif", fontWeight: 600, fontSize: 14.5,
            cursor: cannotSubmit ? "default" : "pointer",
            opacity: cannotSubmit ? 0.6 : 1,
            boxShadow: cannotSubmit ? "none" : "0 8px 20px rgba(122,46,46,.25)",
          }}>
            {status.state === "submitting" ? "Илгээж байна..." : "Бүртгүүлэх"}
          </button>
          {status.message && (
            <div style={{
              fontFamily: "'Ubuntu', sans-serif", fontSize: 13, textAlign: "center",
              color: status.state === "error" ? T.cherry : T.green,
            }}>{status.message}</div>
          )}
        </form>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 10, marginTop: 24 }}>
        <button onClick={() => setView({ name: "training-status" })} style={{
          background: T.card, border: `1px solid ${T.line}`, borderRadius: 999, cursor: "pointer", padding: "10px 18px",
          fontFamily: "'Ubuntu', sans-serif", fontSize: 12.5, fontWeight: 600, color: T.ink,
        }}>Бүртгэлээ шалгах</button>

        <a href="https://www.facebook.com/story.php?story_fbid=1718737009910137&id=100053215639953&mibextid=wwXIfr&rdid=bRHS4Vps7cW2axeE#"
          target="_blank" rel="noopener noreferrer"
          style={{
            display: "inline-flex", alignItems: "center", gap: 6, background: "transparent",
            border: `1px solid ${T.line}`, borderRadius: 999, padding: "10px 18px",
            color: T.inkSoft, fontFamily: "'Ubuntu', sans-serif", fontSize: 12.5, fontWeight: 600, textDecoration: "none",
          }}>
          <Facebook size={14} /> Дэлгэрэнгүй мэдээлэл
        </a>
      </div>
      </div>
      </div>
    </div>
  );
}
