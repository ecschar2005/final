const API_KEY = "bc8a39a248ce8d38bceaa537b1e40a93";

//configuring locations
const cities = {
  nyc: { lat: 40.7128, lon: -74.006 },
  london: { lat: 51.5072, lon: -0.1276 },
  tokyo: { lat: 35.6762, lon: 139.6503 },
  paris: { lat: 48.8566, lon: 2.3522 },
};

let coords = { ...cities.nyc };

//default states
const state = {
  current: { air: 100, weather: 100, road: 100, flood: 100 },
  target: { air: 100, weather: 100, road: 100, flood: 100 },
};

//math formulas
const clamp = (v) => Math.max(0, Math.min(100, v));
const formatPercent = (v) => `${clamp(v).toFixed(2)}%`;
const lerp = (a, b, t = 0.05) => a + (b - a) * t;
const getColor = (v) =>
  v >= 80 ? "#2ecc71" : v >= 50 ? "#f1c40f" : v >= 30 ? "#e67e22" : "#e74c3c";

//fetching data
async function fetchJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(res.statusText); //if not workimg
  return res.json();
}

async function fetchWeather() {
  return fetchJSON(
    `https://api.openweathermap.org/data/2.5/weather?lat=${coords.lat}&lon=${coords.lon}&appid=${API_KEY}`,
  );
}

async function fetchAir() {
  return fetchJSON(
    `https://api.openweathermap.org/data/2.5/air_pollution?lat=${coords.lat}&lon=${coords.lon}&appid=${API_KEY}`,
  );
}

//mapping to percentage
function normalize(v, max) {
  return 1 - Math.min(v / max, 1);
}

function scoreAir(c) {
  return clamp(
    ((normalize(c.pm2_5, 50) +
      normalize(c.pm10, 100) +
      normalize(c.no2, 200) +
      normalize(c.o3, 180) +
      normalize(c.so2, 20) +
      normalize(c.co, 2000)) /
      6) *
      100,
  );
}

function scoreWeather(d) {
  const wind = d.wind?.speed || 0;
  const rain = d.rain?.["1h"] || 0;
  const snow = d.snow?.["1h"] || 0;

  const stress =
    Math.min(wind / 20, 1) * 0.4 +
    Math.min(rain / 10, 1) * 0.4 +
    Math.min(snow / 10, 1) * 0.2;

  return clamp((1 - stress) * 100);
}

function scoreRoad(d) {
  const wind = d.wind?.speed || 0;
  const rain = d.rain?.["1h"] || 0;
  const snow = d.snow?.["1h"] || 0;
  const condition = d.weather?.[0]?.main || "";

  const stormMap = {
    Thunderstorm: 1,
    Rain: 0.6,
    Drizzle: 0.3,
    Snow: 0.5,
  };

  const risk =
    Math.min(wind / 20, 1) * 0.25 +
    Math.min(rain / 10, 1) * 0.35 +
    Math.min(snow / 10, 1) * 0.25 +
    (stormMap[condition] || 0) * 0.15;

  return clamp((1 - risk) * 100);
}

function scoreFlood(d) {
  const rain = d.rain?.["1h"] || 0;
  const wind = d.wind?.speed || 0;
  const snow = d.snow?.["1h"] || 0;

  const risk =
    Math.min(rain / 10, 1) * 0.5 +
    Math.min(wind / 25, 1) * 0.3 +
    Math.min(snow / 10, 1) * 0.2;

  return clamp((1 - risk) * 100);
}

const cityScore = (a, w, r, f) => {
  // base infrastructure health
  const base = a * 0.35 + w * 0.25 + r * 0.25 + f * 0.15;

  // flood penalty (nonlinear impact)
  const floodPenalty = Math.pow((100 - f) / 100, 2) * 20;

  return +clamp(base - floodPenalty).toFixed(2);
};

// ===================== UI =====================
function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function setStatus(id, value) {
  const el = document.getElementById(id);
  if (!el) return;

  const label =
    value >= 80
      ? "GOOD"
      : value >= 50
        ? "STABLE"
        : value >= 30
          ? "UNSTABLE"
          : "CRITICAL";

  el.textContent = label;
  el.style.color = getColor(value);
}

//HTML Canvas operations
function resizeCanvas(canvas) {
  const size = Math.min(canvas.parentElement.offsetWidth - 20, 200);
  canvas.width = size;
  canvas.height = size;
}

function drawRing(id, value, label) {
  const canvas = document.getElementById(id);
  if (!canvas) return;

  resizeCanvas(canvas);
  const ctx = canvas.getContext("2d");

  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  const r = canvas.width * 0.35;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // background
  ctx.beginPath();
  ctx.strokeStyle = "#2a2a2a";
  ctx.lineWidth = 14;
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  // progress
  ctx.beginPath();
  ctx.strokeStyle = getColor(value);
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (value / 100) * Math.PI * 2);
  ctx.stroke();

  // text
  ctx.fillStyle = "#fff";
  ctx.font = "14px Arial";
  ctx.textAlign = "center";

  ctx.fillText(label, cx, cy - 10);
  ctx.fillText(`${Math.round(value)}%`, cx, cy + 18);
}

//60s updating, making sure it is working
async function updateData() {
  try {
    const [weather, air] = await Promise.all([fetchWeather(), fetchAir()]);

    const airScore = scoreAir(air?.list?.[0]?.components || {});
    const weatherScore = scoreWeather(weather || {});
    const roadScore = scoreRoad(weather || {});
    const floodScore = scoreFlood(weather || {});

    state.target = {
      air: airScore,
      weather: weatherScore,
      road: roadScore,
      flood: floodScore,
    };

    setStatus("airStatus", airScore);
    setStatus("weatherStatus", weatherScore);
    setStatus("roadStatus", roadScore);
    setStatus("floodStatus", floodScore);

    setText("airValue", formatPercent(airScore));
    setText("weatherValue", formatPercent(weatherScore));
    setText("roadValue", formatPercent(roadScore));
    setText("floodValue", formatPercent(floodScore));
  } catch (err) {
    console.error("UPDATE FAILED:", err);
  }
}

//updating status
function animate() {
  const c = state.current;
  const t = state.target;

  c.air = lerp(c.air, t.air);
  c.weather = lerp(c.weather, t.weather);
  c.road = lerp(c.road, t.road);
  c.flood = lerp(c.flood, t.flood);

  const city = cityScore(c.air, c.weather, c.road, c.flood);

  drawRing("airCanvas", c.air, "Air Quality");
  drawRing("weatherCanvas", c.weather, "Weather");
  drawRing("roadCanvas", c.road, "Traffic");
  drawRing("floodCanvas", c.flood, "Flood Risk");
  drawRing("cityCanvas", city, "City");

  requestAnimationFrame(animate);
}

document.getElementById("citySelect").addEventListener("change", (e) => {
  coords = { ...cities[e.target.value] };
  state.current = { air: 100, weather: 100, road: 100, flood: 100 };
  state.target = { air: 100, weather: 100, road: 100, flood: 100 };
  updateData();
});

animate();
updateData();
setInterval(updateData, 60000);
