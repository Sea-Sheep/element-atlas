const timings = {
  N: [0, 0, 650], R: [0, 620, 1250], SR: [700, 2000, 2600],
  SSR: [2600, 4100, 4700], UR: [4000, 6400, 7000],
};

export function initTear(stage, button, canvas, reducedMotion, canStart, activate) {
  const context = canvas.getContext("2d");
  let grip;
  let progress = 0;
  let frame = 0;
  let exitTimer;
  let suppressClick = false;
  let particles = [];
  let particleFrame = 0;
  let lastFrame = 0;

  function paintParticles(now) {
    const step = Math.min(32, now - lastFrame);
    lastFrame = now;
    context.clearRect(0, 0, canvas.width, canvas.height);
    particles = particles.filter(particle => particle.life > 0);
    for (const particle of particles) {
      particle.life -= step;
      particle.x += particle.vx * step;
      particle.y += particle.vy * step;
      particle.vy += step * .0008;
      context.globalAlpha = Math.min(1, Math.max(0, particle.life / 180));
      context.fillStyle = particle.color;
      context.fillRect(particle.x, particle.y, particle.size, particle.size * .6);
    }
    particleFrame = particles.length ? requestAnimationFrame(paintParticles) : 0;
  }

  function paint(value) {
    if (!reducedMotion.matches && value > progress + .008) {
      const width = button.offsetWidth;
      const height = button.offsetHeight;
      if (canvas.width !== width * 2 || canvas.height !== height) {
        canvas.width = width * 2;
        canvas.height = height;
      }
      const tint = getComputedStyle(stage).getPropertyValue("--foil-light");
      const count = Math.min(14, Math.ceil((value - progress) * 75));
      for (let index = 0; index < count; index++) {
        particles.push({ x: width * (.5 + progress + (value - progress) * Math.random()), y: height * .125,
          vx: Math.random() * .24 - .05, vy: -.05 - Math.random() * .23, size: 1 + Math.random() * 4,
          life: 150 + Math.random() * 340, color: index % 3 ? tint : "#fff" });
      }
      if (!particleFrame) {
        lastFrame = performance.now();
        particleFrame = requestAnimationFrame(paintParticles);
      }
    }
    progress = value;
    stage.style.setProperty("--tear", value);
  }

  function tween(to, duration, easing, complete = () => {}) {
    cancelAnimationFrame(frame);
    const from = progress;
    const started = performance.now();
    function tick(now) {
      const time = Math.min(1, (now - started) / duration);
      paint(from + (to - from) * easing(time));
      if (time < 1) frame = requestAnimationFrame(tick);
      else complete();
    }
    if (duration) frame = requestAnimationFrame(tick);
    else {
      paint(to);
      complete();
    }
  }

  function reset() {
    cancelAnimationFrame(frame);
    cancelAnimationFrame(particleFrame);
    clearTimeout(exitTimer);
    frame = particleFrame = 0;
    particles = [];
    grip = undefined;
    context.clearRect(0, 0, canvas.width, canvas.height);
    stage.classList.remove("is-gripped", "is-tearing", "is-torn");
    paint(0);
  }

  function play(from, complete) {
    paint(from);
    stage.classList.add("is-tearing", "has-opened");
    tween(1, from === 1 ? 0 : reducedMotion.matches ? 240 : 760,
      time => time * time * (3 - 2 * time), () => {
        stage.classList.add("is-torn");
        exitTimer = setTimeout(complete, reducedMotion.matches ? 45 : 470);
      });
  }

  button.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || !canStart()) return;
    cancelAnimationFrame(frame);
    grip = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, tearing: false };
    button.setPointerCapture(event.pointerId);
    stage.classList.add("is-gripped");
  });

  function move(event) {
    if (grip?.id !== event.pointerId) return;
    const dx = event.clientX - grip.x;
    const dy = event.clientY - grip.y;
    grip.moved ||= Math.hypot(dx, dy) >= 6;
    grip.tearing ||= dx >= 6 && dx > Math.abs(dy) * 1.08;
    if (!grip.tearing) return;
    const distance = Math.min(170, Math.max(92, button.offsetWidth * .72));
    if (dx >= distance - 3) {
      grip = undefined;
      stage.classList.remove("is-gripped");
      suppressClick = true;
      paint(1);
      activate(1);
    } else paint(Math.max(0, dx / distance));
  }

  button.addEventListener("pointermove", move);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    button.addEventListener(type, event => {
      if (grip?.id !== event.pointerId) return;
      if (type === "pointerup") move(event);
      if (!grip) return;
      suppressClick = type !== "pointerup" || grip.moved;
      grip = undefined;
      stage.classList.remove("is-gripped");
      if (progress) tween(0, reducedMotion.matches ? 0 : 560, time => 1 - (1 - time) ** 4);
    });
  }
  button.addEventListener("pointerdown", () => { suppressClick = false; }, { capture: true });
  button.addEventListener("click", event => {
    if (event.detail < 2 && (!event.detail || !suppressClick)) activate(0);
    suppressClick = false;
  });
  button.addEventListener("keydown", event => {
    if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
  });

  return { reset, play };
}

export function initCeremony(stage, card, effects, next, reducedMotion, sound) {
  const timers = new Set();

  function reset() {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    stage.className = "card-stage";
    effects.replaceChildren();
    card.className = "specimen";
    card.hidden = false;
    next.hidden = false;
  }

  function at(time, action) {
    if (!time) return action();
    const timer = setTimeout(() => {
      timers.delete(timer);
      action();
    }, time);
    timers.add(timer);
  }

  function addEffect(className, text = "") {
    const effect = document.createElement("span");
    effect.className = className;
    effect.textContent = text;
    effects.append(effect);
    return effect;
  }

  function burst(count, particles = 0) {
    for (let index = 0; index < count; index++) {
      addEffect("reveal-ring").style.setProperty("--delay", `${index * 105}ms`);
    }
    for (let index = 0; index < particles; index++) {
      const angle = index * 2.39996;
      const distance = 80 + index % 11 * 12;
      const particle = addEffect("reveal-particle");
      particle.style.setProperty("--x", `${Math.cos(angle) * distance}px`);
      particle.style.setProperty("--y", `${Math.sin(angle) * distance}px`);
      particle.style.setProperty("--delay", `${index % 7 * 64}ms`);
      particle.style.setProperty("--size", `${4 + index % 6}px`);
    }
  }

  function bubbleBand(count) {
    addEffect("reveal-band");
    for (let index = 0; index < count; index++) {
      const bubble = addEffect("reveal-bubble");
      bubble.style.setProperty("--left", `${7 + index * 19 % 87}%`);
      bubble.style.setProperty("--size", `${4 + index * 7 % 14}px`);
      bubble.style.setProperty("--delay", `${index % 12 * 74}ms`);
    }
  }

  function play(rarity) {
    reset();
    if (reducedMotion.matches) return sound();
    const [arrive, impact, ready] = timings[rarity];
    stage.classList.add("is-revealing");
    card.hidden = true;
    next.hidden = true;
    if (rarity === "SR" || rarity === "SSR") bubbleBand(rarity === "SR" ? 16 : 28);
    if (rarity === "SSR") at(380, () => addEffect("reveal-mark", rarity));
    if (rarity === "UR") {
      for (const time of [450, 1200, 1800]) at(time, () => {
        burst(1);
        sound("pulse");
      });
      at(2000, () => {
        addEffect("reveal-flash");
        addEffect("reveal-mark", rarity);
        bubbleBand(34);
        sound("impact");
      });
      at(5100, () => card.classList.add("is-unfoiling"));
    }
    at(arrive, () => {
      card.classList.add("is-arriving");
      if (rarity === "UR") card.classList.add("is-foiled");
      card.hidden = false;
      if (rarity !== "UR") sound(rarity === "N" ? "impact" : "flip");
    });
    if (impact) at(impact, () => {
      card.classList.remove("is-foiled", "is-unfoiling");
      burst(rarity === "R" ? 2 : rarity === "SR" ? 4 : 6, rarity === "R" ? 12 : 35);
      sound("impact");
    });
    at(ready, () => { next.hidden = false; });
  }

  return { reset, play };
}
