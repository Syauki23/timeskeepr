(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const pad = (n) => String(n).padStart(2, "0");
  const fmt = (s) =>
    `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  const esc = (t) =>
    t.replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );

  // ---------- State ----------
  const st = { status: "READY", running: false, base: 0, t0: 0 };
  let schedules = []; // {id,label,sec,state:'wait'|'done'|'skip'}
  let history = [];
  let editId = null,
    uid = 1,
    seq = 1;
  let isSequential = false; // Mode berantai
  let pw = null; // jendela layar presentasi
  const elapsed = () =>
    st.running ? st.base + (performance.now() - st.t0) : st.base;

  // ---------- Preferences ----------
  const prefs = { sound: "digital", vol: 70, theme: "light" };
  try {
    Object.assign(
      prefs,
      JSON.parse(localStorage.getItem("smartReminderPrefs")) || {},
    );
  } catch (e) {}
  const savePrefs = () => {
    try {
      localStorage.setItem("smartReminderPrefs", JSON.stringify(prefs));
    } catch (e) {}
  };

  // ---------- Audio (Web Audio API) ----------
  let ctx = null,
    master = null,
    active = [],
    loopTimer = null;
  function ensureAudio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === "suspended") ctx.resume();
  }
  function tone(freq, at, dur, type, gain) {
    const o = ctx.createOscillator(),
      g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    const t = ctx.currentTime + at;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + dur + 0.05);
    active.push(o);
    o.onended = () => {
      active = active.filter((x) => x !== o);
    };
  }
  function playSound(type) {
    ensureAudio();
    if (!ctx) return;
    stopSound();
    master = ctx.createGain();
    master.gain.value = Math.pow(prefs.vol / 100, 2);
    master.connect(ctx.destination);
    if (type === "digital") {
      [0, 0.28, 0.56].forEach((d) => tone(1200, d, 0.16, "square", 0.35));
    } else if (type === "classic") {
      for (let i = 0; i < 12; i++) {
        tone(880, i * 0.5, 0.22, "sawtooth", 0.4);
        tone(660, i * 0.5 + 0.25, 0.22, "sawtooth", 0.4);
      }
    } else if (type === "buzzer") {
      for (let i = 0; i < 6; i++) {
        tone(220, i * 0.35, 0.2, "sawtooth", 0.5);
        tone(185, i * 0.35 + 0.05, 0.2, "square", 0.4);
      }
    } else if (type === "chime") {
      [523, 659, 784, 1047, 1319].forEach((f, i) =>
        tone(f, i * 0.2, 0.6, "sine", 0.4),
      );
      [1047, 1319, 1568].forEach((f, i) =>
        tone(f, 1.2 + i * 0.25, 0.8, "sine", 0.3),
      );
    } else if (type === "siren") {
      for (let i = 0; i < 20; i++) {
        const f = 400 + i * 60;
        tone(f, i * 0.08, 0.12, "sawtooth", 0.35);
      }
      for (let i = 0; i < 20; i++) {
        const f = 1600 - i * 60;
        tone(f, 1.6 + i * 0.08, 0.12, "sawtooth", 0.35);
      }
    } else if (type === "bell") {
      [440, 880, 1320, 1760].forEach((f, i) =>
        tone(f, 0, 2.0 - i * 0.3, "sine", 0.45 - i * 0.08),
      );
      [440, 880, 1320, 1760].forEach((f, i) =>
        tone(f, 2.2, 2.0 - i * 0.3, "sine", 0.45 - i * 0.08),
      );
    } else if (type === "trumpet") {
      [523, 523, 659, 784, 784, 1047].forEach((f, i) => {
        tone(f, i * 0.22, 0.2, "square", 0.3);
        tone(f * 1.005, i * 0.22, 0.2, "sawtooth", 0.2);
      });
    } else if (type === "birds") {
      const chirps = [
        2200, 2600, 2400, 2800, 2100, 2700, 2500, 2900, 2300, 2650,
      ];
      chirps.forEach((f, i) => tone(f, i * 0.15, 0.08, "sine", 0.35));
      chirps
        .reverse()
        .forEach((f, i) => tone(f, 1.6 + i * 0.12, 0.06, "sine", 0.3));
    } else if (type === "marimba") {
      [523, 587, 659, 784, 880, 784, 659, 587].forEach((f, i) => {
        tone(f, i * 0.18, 0.25, "sine", 0.45);
        tone(f * 2, i * 0.18, 0.12, "sine", 0.15);
      });
    } else if (type === "emergency") {
      for (let i = 0; i < 16; i++) {
        tone(i % 2 ? 1500 : 900, i * 0.15, 0.12, "square", 0.4);
      }
    } else if (type === "gong") {
      [130, 260, 390, 520, 650].forEach((f, i) =>
        tone(f, 0, 3.0 - i * 0.4, "sine", 0.5 - i * 0.08),
      );
      tone(130, 3.2, 2.5, "sine", 0.4);
    } else {
      tone(784, 0, 0.5, "sine", 0.5);
      tone(1047, 0.22, 0.8, "sine", 0.45);
    }
  }
  function stopSound() {
    active.forEach((o) => {
      try {
        o.stop();
      } catch (e) {}
    });
    active = [];
    if (master) {
      try {
        master.disconnect();
      } catch (e) {}
      master = null;
    }
  }

  // ---------- Rendering ----------
  function setStatus(s) {
    st.status = s;
    const el = $("#status");
    el.textContent = s;
    el.className = "pill s-" + s.toLowerCase();
    document.body.classList.toggle("running", s === "RUNNING");
    $("#btnStart").textContent = s === "PAUSED" ? "Resume" : "Start";
    $("#btnStart").disabled = s === "RUNNING";
    $("#btnPause").disabled = s !== "RUNNING";
    $("#btnStop").disabled = !(s === "RUNNING" || s === "PAUSED");
  }
  function renderClock() {
    const sec = Math.floor(elapsed() / 1000);
    $("#clock").textContent = fmt(sec);
    const nx = isSequential
      ? schedules.find((s) => s.state === "wait")
      : schedules
          .filter((s) => s.state === "wait")
          .sort((a, b) => a.sec - b.sec)[0];
    $("#next").textContent = nx
      ? `Berikutnya: ${nx.label} pada ${fmt(nx.sec)} (${fmt(Math.max(0, nx.sec - sec))} lagi)`
      : "Tidak ada jadwal yang menunggu";
    document.title = (st.running ? fmt(sec) + " · " : "") + "SMART REMINDER";
  }
  function renderList() {
    const ul = $("#list");
    if (!schedules.length) {
      ul.innerHTML =
        '<li class="empty">Belum ada jadwal. Tambahkan di atas.</li>';
      return;
    }
    const names = {
      wait: ["b-wait", "Menunggu"],
      done: ["b-done", "Selesai"],
      skip: ["b-skip", "Terlewat"],
    };
    ul.innerHTML = schedules
      .map(
        (s, i) =>
          `<li><span class="t">${fmt(s.sec)}</span><span class="n">${esc(s.label)}</span>
     <span class="badge ${names[s.state][0]}">${names[s.state][1]}</span>
     <button class="mini" data-act="up" data-id="${s.id}" ${i === 0 ? "disabled" : ""}>↑</button>
     <button class="mini" data-act="down" data-id="${s.id}" ${i === schedules.length - 1 ? "disabled" : ""}>↓</button>
     <button class="mini" data-act="edit" data-id="${s.id}">Edit</button>
     <button class="mini d" data-act="del" data-id="${s.id}">Hapus</button></li>`,
      )
      .join("");
  }
  function renderHist() {
    $("#hist").innerHTML = history.length
      ? history
          .map(
            (h) =>
              `<li><span class="t">${fmt(h.sec)}</span><span class="n">${esc(h.label)}</span><span class="badge b-done">Berhasil berbunyi · ${h.at}</span></li>`,
          )
          .join("")
      : '<li class="empty">Belum ada alarm yang berbunyi.</li>';
  }
  const msg = (t) => {
    $("#msg").textContent = t || "";
  };

  // ---------- Alarm engine ----------
  function fire(items) {
    items.forEach((s) => {
      s.state = "done";
      const d = new Date();
      history.unshift({
        label: s.label,
        sec: s.sec,
        at: `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
      });
    });
    const last = items[items.length - 1];
    playSound(prefs.sound);
    $("#mTitle").textContent =
      items.length > 1 ? `${items.length} pengingat tercapai` : last.label;
    $("#mTime").textContent =
      items.length > 1
        ? items.map((i) => fmt(i.sec)).join(", ")
        : fmt(last.sec);
    $("#modal").hidden = false;
    push({
      alarm: { title: $("#mTitle").textContent, time: $("#mTime").textContent },
    });
    renderList();
    renderHist();

    if (isSequential) {
      // Hold at zero while the alarm dialog is open; dismissal starts the next interval.
      st.running = false;
      st.base = 0;
      setStatus("PAUSED");
      renderClock();
    }
  }
  function continueSequence() {
    if (!isSequential) return;
    if (!schedules.some((s) => s.state === "wait")) {
      st.running = false;
      st.base = 0;
      setStatus("STOPPED");
      renderClock();
      return;
    }
    st.base = 0;
    st.t0 = performance.now();
    st.running = true;
    setStatus("RUNNING");
    renderClock();
  }
  function tick() {
    renderClock();
    push();
    if (!st.running) return;
    const e = elapsed();
    let due;
    if (isSequential) {
      const next = schedules.find((s) => s.state === "wait");
      due = next && next.sec * 1000 <= e ? [next] : [];
    } else {
      due = schedules
        .filter((s) => s.state === "wait" && s.sec * 1000 <= e)
        .sort((a, b) => a.sec - b.sec);
    }
    if (due.length) fire(due);
  }
  setInterval(tick, 200);
  document.addEventListener("visibilitychange", tick);

  // ---------- Timer controls ----------
  function resetSession() {
    st.running = false;
    st.base = 0;
    schedules.forEach((s) => (s.state = "wait"));
    history = [];
    stopSound();
    $("#modal").hidden = true;
    push({ dismiss: true });
    setStatus("READY");
    renderList();
    renderHist();
    renderClock();
  }
  $("#btnStart").onclick = () => {
    ensureAudio();
    if (isSequential && st.status === "PAUSED") {
      continueSequence();
      return;
    }
    if (st.status === "STOPPED") resetSession();
    st.t0 = performance.now();
    st.running = true;
    setStatus("RUNNING");
    tick();
  };
  $("#btnPause").onclick = () => {
    st.base = elapsed();
    st.running = false;
    setStatus("PAUSED");
    renderClock();
  };
  $("#btnStop").onclick = () => {
    st.base = elapsed();
    st.running = false;
    stopSound();
    setStatus("STOPPED");
    renderClock();
  };
  $("#btnReset").onclick = () => {
    if (st.status === "READY" && st.base === 0 && !history.length) return;
    askConfirm(
      "Reset timer ke 00:00:00? Riwayat dan status jadwal akan dikosongkan.",
      resetSession,
    );
  };

  // ---------- Schedule form ----------
  function resetForm() {
    editId = null;
    ["#inH", "#inM", "#inS"].forEach((i) => ($(i).value = 0));
    $("#inL").value = "";
    $("#btnAdd").textContent = "Tambah jadwal";
    $("#btnCancel").hidden = true;
  }
  $("#btnAdd").onclick = () => {
    const h = parseInt($("#inH").value) || 0,
      m = parseInt($("#inM").value) || 0,
      s = parseInt($("#inS").value) || 0;
    if (h < 0 || m < 0 || s < 0) return msg("Waktu tidak boleh negatif.");
    if (m > 59 || s > 59) return msg("Menit dan detik maksimal 59.");
    const sec = h * 3600 + m * 60 + s;
    if (sec <= 0) return msg("Waktu harus lebih dari 00:00:00.");
    if (schedules.some((x) => x.sec === sec && x.id !== editId))
      return msg(`Jadwal ${fmt(sec)} sudah ada.`);
    const label = $("#inL").value.trim();
    const live =
      st.status === "RUNNING" ||
      st.status === "PAUSED" ||
      st.status === "STOPPED";
    const state = isSequential
      ? "wait"
      : live && sec * 1000 <= elapsed()
        ? "skip"
        : "wait";
    if (editId) {
      const it = schedules.find((x) => x.id === editId);
      if (it.sec !== sec) it.state = state;
      it.sec = sec;
      it.label = label || it.label;
    } else {
      schedules.push({
        id: uid++,
        label: label || `Pengingat ${seq}`,
        sec,
        state,
      });
      seq++;
    }
    msg("");
    resetForm();
    renderList();
    renderClock();
  };
  $("#btnCancel").onclick = () => {
    resetForm();
    msg("");
  };
  $("#btnClear").onclick = () => {
    if (schedules.length)
      askConfirm("Hapus semua jadwal?", () => {
        schedules = [];
        seq = 1;
        resetForm();
        renderList();
        renderClock();
      });
  };
  $("#inSeq").onchange = (e) => {
    isSequential = e.target.checked;
  };
  $("#list").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const id = +b.dataset.id,
      it = schedules.find((x) => x.id === id);
    if (!it) return;
    if (b.dataset.act === "del") {
      schedules = schedules.filter((x) => x.id !== id);
      if (editId === id) resetForm();
      renderList();
      renderClock();
    } else if (b.dataset.act === "up" || b.dataset.act === "down") {
      const idx = schedules.findIndex((x) => x.id === id);
      if (b.dataset.act === "up" && idx > 0) {
        [schedules[idx], schedules[idx - 1]] = [
          schedules[idx - 1],
          schedules[idx],
        ];
        renderList();
      } else if (b.dataset.act === "down" && idx < schedules.length - 1) {
        [schedules[idx], schedules[idx + 1]] = [
          schedules[idx + 1],
          schedules[idx],
        ];
        renderList();
      }
    } else {
      editId = id;
      $("#inH").value = Math.floor(it.sec / 3600);
      $("#inM").value = Math.floor((it.sec % 3600) / 60);
      $("#inS").value = it.sec % 60;
      $("#inL").value = it.label;
      $("#btnAdd").textContent = "Simpan perubahan";
      $("#btnCancel").hidden = false;
      $("#inL").focus();
    }
  };
  ["#inH", "#inM", "#inS", "#inL"].forEach((i) =>
    $(i).addEventListener("keydown", (e) => {
      if (e.key === "Enter") $("#btnAdd").click();
    }),
  );

  // ---------- Sound settings ----------
  $("#selSound").onchange = (e) => {
    prefs.sound = e.target.value;
    savePrefs();
  };
  $("#vol").oninput = (e) => {
    prefs.vol = +e.target.value;
    $("#volVal").textContent = prefs.vol + "%";
    if (master) master.gain.value = Math.pow(prefs.vol / 100, 2);
    savePrefs();
  };
  $("#btnTest").onclick = () => playSound(prefs.sound);
  $("#btnMute").onclick = stopSound;
  $("#mClose").onclick = () => {
    $("#modal").hidden = true;
    push({ dismiss: true });
    continueSequence();
  };
  $("#mMute").onclick = () => {
    stopSound();
    $("#modal").hidden = true;
    push({ dismiss: true });
    continueSequence();
  };

  // ---------- Theme & fullscreen ----------
  function applyTheme() {
    document.documentElement.dataset.theme = prefs.theme;
    $("#btnTheme").textContent =
      prefs.theme === "dark" ? "Mode Terang" : "Mode Gelap";
  }
  $("#btnTheme").onclick = () => {
    prefs.theme = prefs.theme === "dark" ? "light" : "dark";
    applyTheme();
    savePrefs();
  };
  $("#btnFull").onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen)
      document.documentElement.requestFullscreen();
  };
  document.addEventListener("fullscreenchange", () => {
    $("#btnFull").textContent = document.fullscreenElement
      ? "Keluar Layar Penuh"
      : "Layar Penuh";
  });

  // ---------- Layar presentasi (jam besar di monitor/TV kedua) ----------
  const bc =
    typeof BroadcastChannel !== "undefined"
      ? new BroadcastChannel("smart-reminder")
      : null;
  function push(extra) {
    const n = isSequential
      ? schedules.find((x) => x.state === "wait")
      : schedules
          .filter((x) => x.state === "wait")
          .sort((a, b) => a.sec - b.sec)[0];
    const m = Object.assign(
      {
        sr: 1,
        elapsed: elapsed(),
        running: st.running,
        status: st.status,
        theme: prefs.theme,
        next: n ? { label: n.label, sec: n.sec } : null,
      },
      extra || {},
    );
    if (pw && !pw.closed) {
      try {
        pw.postMessage(m, "*");
      } catch (e) {}
    } // jalur 1: jendela yang dibuka tombol
    try {
      if (bc) bc.postMessage(m);
    } catch (e) {} // jalur 2: BroadcastChannel
    try {
      localStorage.setItem(
        "smartReminderSync",
        JSON.stringify(Object.assign({ t: Date.now() }, m)),
      );
    } catch (e) {} // jalur 3
  }
  $("#btnPresent").onclick = async () => {
    if (pw && !pw.closed) {
      pw.focus();
      return;
    }
    pw = window.open(
      "display.html",
      "smartReminderDisplay",
      "popup=yes,width=1280,height=720",
    );
    if (!pw) {
      msg(
        "Pop-up diblokir browser. Izinkan pop-up untuk halaman ini, lalu klik Layar Presentasi lagi.",
      );
      return;
    }
    try {
      // Chrome/Edge: pindahkan otomatis ke layar kedua (izinkan permintaan "window management")
      if (window.getScreenDetails) {
        const sc = (await window.getScreenDetails()).screens.find(
          (x) => !x.isPrimary,
        );
        if (sc) {
          pw.moveTo(sc.left, sc.top);
          pw.resizeTo(sc.width, sc.height);
        }
      }
    } catch (e) {}
  };
  // Konfirmasi tanpa dialog bawaan browser (dialog bawaan membuat layar presentasi keluar dari fullscreen)
  let cbOk = null;
  function askConfirm(t, ok) {
    $("#cText").textContent = t;
    cbOk = ok;
    $("#confirm").hidden = false;
    $("#cYes").focus();
  }
  $("#cYes").onclick = () => {
    $("#confirm").hidden = true;
    const f = cbOk;
    cbOk = null;
    if (f) f();
  };
  $("#cNo").onclick = () => {
    $("#confirm").hidden = true;
    cbOk = null;
  };
  window.addEventListener("message", (e) => {
    if (e.source === pw && e.data && e.data.ready) push();
  });

  // ---------- Init ----------
  $("#selSound").value = prefs.sound;
  $("#vol").value = prefs.vol;
  $("#volVal").textContent = prefs.vol + "%";
  applyTheme();
  setStatus("READY");
  renderList();
  renderHist();
  renderClock();
})();
