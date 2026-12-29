// ==========================
// ZodiBot — Logique pure des nouveautés (sans discord.js)
// Testable avec node:test.
// ==========================

// ---------- Dates (Europe/Paris) ----------
function parisParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    weekday: "short",
    hourCycle: "h23"
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value || "";
  const weekdayMap = { lun: 0, mar: 1, mer: 2, jeu: 3, ven: 4, sam: 5, dim: 6 };
  const weekdayKey = get("weekday").toLowerCase().replace(/[^a-z]/g, "");
  const year = Number(get("year"));
  const month = Number(get("month"));
  const day = Number(get("day"));
  return {
    year,
    month,
    day,
    hour: Number(get("hour")),
    minute: Number(get("minute")),
    second: Number(get("second")),
    weekday: weekdayMap[weekdayKey] ?? 0
  };
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function parisDayKey(date = new Date()) {
  const p = parisParts(date);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

function parisMonthKey(date = new Date()) {
  const p = parisParts(date);
  return `${p.year}-${pad2(p.month)}`;
}

// Clé de semaine ISO (lundi -> dimanche) calculée sur la date de Paris.
function parisWeekKey(date = new Date()) {
  const p = parisParts(date);
  const utc = new Date(Date.UTC(p.year, p.month - 1, p.day));
  const dayNum = utc.getUTCDay() || 7; // lundi=1 ... dimanche=7
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const isoYear = utc.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const week = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
  return `${isoYear}-W${pad2(week)}`;
}

function getMsUntilNextParisMidnight(date = new Date()) {
  const p = parisParts(date);
  const nowParis = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const nextParis = Date.UTC(p.year, p.month - 1, p.day + 1, 0, 0, 0);
  return Math.max(1000, nextParis - nowParis);
}

// Prochain dimanche à `hour`:`minute` (heure de Paris), sous forme de timestamp.
function getNextSundayTimestamp(hour = 20, minute = 0, date = new Date()) {
  const p = parisParts(date);
  const daysUntilSunday = (6 - p.weekday + 7) % 7;
  const candidateParis = Date.UTC(p.year, p.month - 1, p.day + daysUntilSunday, hour, minute, 0);
  const nowParis = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  let diff = candidateParis - nowParis;
  if (diff <= 0) diff += 7 * 86400000;
  return date.getTime() + diff;
}

// Vrai si on est dimanche à partir de `hour`:`minute` (heure de Paris).
function isSundayAfter(hour = 20, minute = 0, date = new Date()) {
  const p = parisParts(date);
  if (p.weekday !== 6) return false;
  return p.hour > hour || (p.hour === hour && p.minute >= minute);
}

function formatShortDuration(ms) {
  const totalSeconds = Math.max(1, Math.ceil(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}j ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return seconds === 0 ? `${minutes}m` : `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

// ---------- Outils génériques ----------
function hashString(text) {
  let h = 2166136261;
  const s = String(text || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickRandom(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  return list[Math.floor(Math.random() * list.length)];
}

// Tirage pondéré : entrées { weight }.
function weightedPick(entries) {
  const total = entries.reduce((sum, e) => sum + Math.max(0, Number(e.weight) || 0), 0);
  if (total <= 0) return null;
  let roll = Math.random() * total;
  for (const entry of entries) {
    roll -= Math.max(0, Number(entry.weight) || 0);
    if (roll < 0) return entry;
  }
  return entries[entries.length - 1];
}

function normalizeText(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function progressBar(value, max, size = 10) {
  const safeMax = Math.max(1, Number(max) || 1);
  const ratio = Math.max(0, Math.min(1, (Number(value) || 0) / safeMax));
  const filled = Math.round(ratio * size);
  return "▰".repeat(filled) + "▱".repeat(Math.max(0, size - filled));
}

// ---------- Récompense quotidienne ----------
const DAILY_BASE_REWARD = 300;
const DAILY_BONUS_PER_DAY = 100;
const DAILY_BONUS_MAX_DAYS = 6;

function dailyReward(streak) {
  const safeStreak = Math.max(1, Math.floor(Number(streak) || 1));
  return DAILY_BASE_REWARD + DAILY_BONUS_PER_DAY * Math.min(safeStreak - 1, DAILY_BONUS_MAX_DAYS);
}

// ---------- Quêtes journalières ----------
const QUEST_POOL = [
  { id: "daily1", group: "quotidien", label: "Réclame ta récompense du jour", track: "daily", target: 1, reward: 200 },
  { id: "lottery1", group: "quotidien", label: "Achète 1 ticket de loterie", track: "lottery", target: 1, reward: 200 },
  { id: "raid1", group: "quotidien", label: "Attaque le boss de raid 1 fois", track: "raid", target: 1, reward: 200 },
  { id: "game3", group: "jeux", label: "Joue 3 parties (tous jeux)", track: "game", target: 3, reward: 400 },
  { id: "dice2", group: "jeux", label: "Lance les dés 2 fois", track: "dice", target: 2, reward: 300 },
  { id: "coin3", group: "jeux", label: "Joue 3 fois à Pile ou face", track: "coin", target: 3, reward: 250 },
  { id: "mc3", group: "jeux", label: "Fais 3 actions Minecraft", track: "mc", target: 3, reward: 350 },
  { id: "dg1", group: "jeux", label: "Lance 1 donjon", track: "donjon", target: 1, reward: 350 },
  { id: "pk1", group: "jeux", label: "Lance 1 combat Pokémon", track: "pokemon", target: 1, reward: 300 },
  { id: "zombie2", group: "jeux", label: "Fais 2 actions Apocalypse Zombie", track: "zombie", target: 2, reward: 300 },
  { id: "ttt1", group: "nouveautes", label: "Joue 1 partie de Morpion", track: "morpion", target: 1, reward: 300 },
  { id: "p4_1", group: "nouveautes", label: "Joue 1 partie de Puissance 4", track: "p4", target: 1, reward: 300 },
  { id: "pendu1", group: "nouveautes", label: "Joue 1 partie de Pendu", track: "pendu", target: 1, reward: 300 },
  { id: "quiz1", group: "nouveautes", label: "Réponds à 1 devinette de Zodi", track: "quiz", target: 1, reward: 250 }
];

function getQuestById(id) {
  return QUEST_POOL.find((q) => q.id === id) || null;
}

// 3 quêtes par jour : 1 quotidien + 1 jeu existant + 1 nouveauté. Déterministe par jour.
function getDailyQuests(dayKey) {
  const byGroup = (group) => QUEST_POOL.filter((q) => q.group === group);
  const pick = (group) => {
    const list = byGroup(group);
    const index = hashString(`${dayKey}:${group}`) % list.length;
    return list[index];
  };
  return [pick("quotidien"), pick("jeux"), pick("nouveautes")];
}

// ---------- Succès ----------
const ACHIEVEMENTS = [
  { id: "daily_1", group: "Quotidien", label: "Premier jour", desc: "Réclamer la récompense du jour 1 fois", reward: 200, check: (f) => (f.stats.total.daily || 0) >= 1 },
  { id: "daily_7", group: "Quotidien", label: "Semaine parfaite", desc: "Atteindre une série de 7 jours", reward: 1000, check: (f) => (f.daily.bestStreak || 0) >= 7 },
  { id: "daily_30", group: "Quotidien", label: "Légende du quotidien", desc: "Réclamer la récompense 30 jours au total", reward: 2000, check: (f) => (f.stats.total.daily || 0) >= 30 },
  { id: "quests_10", group: "Quotidien", label: "Aventurier", desc: "Réclamer 10 quêtes", reward: 600, check: (f) => (f.stats.total.quests || 0) >= 10 },
  { id: "rich_1k", group: "Memocoins", label: "Petit épargnant", desc: "Posséder 1 000 Memocoins", reward: 200, check: (f, total) => total >= 1000 },
  { id: "rich_10k", group: "Memocoins", label: "Riche", desc: "Posséder 10 000 Memocoins", reward: 800, check: (f, total) => total >= 10000 },
  { id: "rich_100k", group: "Memocoins", label: "Millionnaire", desc: "Posséder 100 000 Memocoins", reward: 2500, check: (f, total) => total >= 100000 },
  { id: "games_10", group: "Jeux", label: "Joueur", desc: "Jouer 10 parties", reward: 300, check: (f) => (f.stats.total.game || 0) >= 10 },
  { id: "games_100", group: "Jeux", label: "Habitué", desc: "Jouer 100 parties", reward: 1000, check: (f) => (f.stats.total.game || 0) >= 100 },
  { id: "mc_10", group: "Jeux", label: "Bûcheron", desc: "Faire 10 actions Minecraft", reward: 300, check: (f) => (f.stats.total.mc || 0) >= 10 },
  { id: "donjon_1", group: "Jeux", label: "Premier donjon", desc: "Lancer 1 donjon", reward: 400, check: (f) => (f.stats.total.donjon || 0) >= 1 },
  { id: "donjon_10", group: "Jeux", label: "Vétéran du donjon", desc: "Lancer 10 donjons", reward: 1200, check: (f) => (f.stats.total.donjon || 0) >= 10 },
  { id: "pokemon_1", group: "Jeux", label: "Dresseur", desc: "Lancer 1 combat Pokémon", reward: 300, check: (f) => (f.stats.total.pokemon || 0) >= 1 },
  { id: "pokemon_10", group: "Jeux", label: "Champion", desc: "Lancer 10 combats Pokémon", reward: 1000, check: (f) => (f.stats.total.pokemon || 0) >= 10 },
  { id: "zombie_10", group: "Jeux", label: "Survivant", desc: "Faire 10 actions Apocalypse Zombie", reward: 400, check: (f) => (f.stats.total.zombie || 0) >= 10 },
  { id: "board_1", group: "Nouveautés", label: "Stratège", desc: "Jouer 1 partie de Morpion ou Puissance 4", reward: 200, check: (f) => ((f.stats.total.morpion || 0) + (f.stats.total.p4 || 0)) >= 1 },
  { id: "board_win_1", group: "Nouveautés", label: "Première victoire", desc: "Gagner 1 partie de Morpion ou Puissance 4", reward: 300, check: (f) => (f.stats.total.board_win || 0) >= 1 },
  { id: "pendu_1", group: "Nouveautés", label: "Mot de passe", desc: "Gagner 1 partie de Pendu", reward: 250, check: (f) => (f.stats.total.pendu_win || 0) >= 1 },
  { id: "quiz_1", group: "Nouveautés", label: "Cerveau", desc: "Répondre correctement à 1 devinette de Zodi", reward: 200, check: (f) => (f.stats.total.quiz_win || 0) >= 1 },
  { id: "quiz_10", group: "Nouveautés", label: "Encyclopédie", desc: "Répondre correctement à 10 devinettes", reward: 800, check: (f) => (f.stats.total.quiz_win || 0) >= 10 },
  { id: "lottery_1", group: "Nouveautés", label: "Joueur de loterie", desc: "Acheter 1 ticket de loterie", reward: 200, check: (f) => (f.stats.total.lottery || 0) >= 1 },
  { id: "lottery_win", group: "Nouveautés", label: "Chanceux", desc: "Gagner un tirage de la loterie", reward: 1000, check: (f) => (f.stats.total.lottery_win || 0) >= 1 },
  { id: "raid_1", group: "Nouveautés", label: "Chasseur de boss", desc: "Participer à un raid vaincu", reward: 400, check: (f) => (f.stats.total.raid_win || 0) >= 1 },
  { id: "event_1", group: "Nouveautés", label: "Esprit de fête", desc: "Ouvrir 1 cadeau d'événement saisonnier", reward: 300, check: (f) => (f.stats.total.event || 0) >= 1 },
  { id: "podium_1", group: "Nouveautés", label: "Sur le podium", desc: "Finir dans le top 3 du tournoi hebdomadaire", reward: 800, check: (f) => (f.stats.total.podium || 0) >= 1 }
];

function getAchievementById(id) {
  return ACHIEVEMENTS.find((a) => a.id === id) || null;
}

// ---------- Loterie ----------
const LOTTERY_TICKET_PRICE = 250;
const LOTTERY_BULK_COUNT = 5;
const LOTTERY_BULK_PRICE = LOTTERY_TICKET_PRICE * LOTTERY_BULK_COUNT;

function totalTickets(tickets) {
  if (!tickets || typeof tickets !== "object") return 0;
  return Object.values(tickets).reduce((sum, n) => sum + Math.max(0, Math.floor(Number(n) || 0)), 0);
}

// Choisit un gagnant proportionnellement au nombre de tickets. Retourne null si aucun ticket.
function pickLotteryWinner(tickets) {
  const entries = Object.entries(tickets || {})
    .map(([userId, count]) => ({ userId, weight: Math.max(0, Math.floor(Number(count) || 0)) }))
    .filter((e) => e.weight > 0);
  const winner = weightedPick(entries);
  return winner ? winner.userId : null;
}

// ---------- Tournoi hebdomadaire ----------
const TOURNAMENT_REWARDS = [1500, 750, 350];
const POKEMON_TOURNAMENT_REWARDS = [800, 400, 200];

// participants : tableau d'objets { userId, points }. Retourne le podium trié avec récompenses.
function buildPodium(participants, rewards) {
  const sorted = (Array.isArray(participants) ? participants : [])
    .filter((p) => p && p.userId && (Number(p.points) || 0) > 0)
    .sort((a, b) => (Number(b.points) || 0) - (Number(a.points) || 0))
    .slice(0, rewards.length);
  return sorted.map((p, index) => ({
    userId: p.userId,
    points: Number(p.points) || 0,
    rank: index + 1,
    reward: rewards[index] || 0
  }));
}

// ---------- Raid de boss ----------
const RAID_BOSSES = [
  { name: "🐉 Dragonnet", hp: 1500 },
  { name: "☠️ Liche suprême", hp: 2500 },
  { name: "🗿 Titan de pierre", hp: 3500 },
  { name: "🔥 Archidémon", hp: 4500 },
  { name: "🐙 Kraken des caves", hp: 5500 }
];
const RAID_ATTACK_COOLDOWN_MS = 8000;
const RAID_PARTICIPATION_REWARD = 300;
const RAID_TOP_BONUS = 500;

function computeRaidDamage({ powerLevel = 0, skillLevel = 0, classType = "guerrier" } = {}, random = Math.random) {
  const base = 40 + Math.max(0, Number(powerLevel) || 0) * 10 + Math.max(0, Number(skillLevel) || 0) * 6;
  const classBonus = classType === "guerrier" ? 6 : 0;
  let damage = base + classBonus + Math.floor(random() * 21);
  const crit = random() < 0.15;
  if (crit) damage = Math.round(damage * 1.5);
  return { damage, crit };
}

// Répartit les récompenses quand le boss est vaincu.
function computeRaidRewards(damageByUser, totalHp) {
  const entries = Object.entries(damageByUser || {})
    .map(([userId, damage]) => ({ userId, damage: Math.max(0, Number(damage) || 0) }))
    .filter((e) => e.damage > 0);
  const totalDamage = entries.reduce((sum, e) => sum + e.damage, 0) || Math.max(1, Number(totalHp) || 1);
  const top = entries.slice().sort((a, b) => b.damage - a.damage)[0] || null;
  return entries.map((e) => ({
    userId: e.userId,
    damage: e.damage,
    reward: RAID_PARTICIPATION_REWARD + Math.floor(RAID_PARTICIPATION_REWARD * (e.damage / totalDamage)) + (top && top.userId === e.userId ? RAID_TOP_BONUS : 0),
    top: Boolean(top && top.userId === e.userId)
  }));
}

// ---------- Événements saisonniers ----------
const SEASONAL_GIFTS = {
  christmas: {
    key: "christmas",
    emoji: "🎄",
    label: "Noël",
    description: "Cadeau de Noël : un peu de ressources Minecraft et des Memocoins chaque jour de décembre.",
    coins: 250,
    gifts: [
      { field: "diamonds", amount: 3, label: "3 diamants" },
      { field: "goldIngot", amount: 2, label: "2 lingots d'or" },
      { field: "emeralds", amount: 5, label: "5 émeraudes" },
      { field: "netheriteScrap", amount: 1, label: "1 fragment de netherite" },
      { field: "ironIngot", amount: 4, label: "4 lingots de fer" }
    ]
  },
  halloween: {
    key: "halloween",
    emoji: "🎃",
    label: "Halloween",
    description: "Cadeau d'Halloween : quelques ressources Minecraft et des Memocoins chaque jour (25 au 31 octobre).",
    coins: 150,
    gifts: [
      { field: "emeralds", amount: 3, label: "3 émeraudes" },
      { field: "blazeRods", amount: 1, label: "1 bâton de blaze" },
      { field: "coal", amount: 6, label: "6 charbons" },
      { field: "ironIngot", amount: 4, label: "4 lingots de fer" }
    ]
  }
};

function getSeasonalEvent(date = new Date()) {
  const p = parisParts(date);
  if (p.month === 12) return SEASONAL_GIFTS.christmas;
  if (p.month === 10 && p.day >= 25) return SEASONAL_GIFTS.halloween;
  return null;
}

function describeNextSeasonalEvent(date = new Date()) {
  const p = parisParts(date);
  const next = [];
  if (!(p.month === 10 && p.day >= 25) && (p.month < 10 || (p.month === 10 && p.day < 25))) {
    next.push({ ts: Date.UTC(p.year, 9, 25), label: "🎃 Halloween (25 au 31 octobre)" });
  }
  if (p.month < 12) {
    next.push({ ts: Date.UTC(p.year, 11, 1), label: "🎄 Noël (1er au 31 décembre)" });
  } else {
    next.push({ ts: Date.UTC(p.year + 1, 9, 25), label: "🎃 Halloween (25 au 31 octobre)" });
  }
  next.sort((a, b) => a.ts - b.ts);
  return next[0]?.label || "Aucun événement prévu.";
}

function getSeasonalGift(event, seed) {
  if (!event || !Array.isArray(event.gifts) || !event.gifts.length) return null;
  const gift = event.gifts[hashString(`${event.key}:${seed}`) % event.gifts.length];
  return { ...gift, coins: event.coins || 0 };
}

// ---------- Commentaires de Zodi (banque locale, sans coût OpenRouter) ----------
const ZODI_COMMENTS = {
  win: [
    "Beau travail ! Zodi valide cette victoire.",
    "Et hop, une victoire bien méritée !",
    "Zodi applaudit : tu as assuré."
  ],
  lose: [
    "Pas grave, on retente ? Zodi croit en toi.",
    "La prochaine est la bonne, courage !",
    "Zodi note la défaite et attend la revanche."
  ],
  bigWin: [
    "Waouh, quelle somme ! Zodi est impressionné.",
    "Gros gain ! Zodi va finir jaloux.",
    "Jackpot ! Zodi te félicite chaleureusement."
  ],
  daily: [
    "Encore un jour de plus, Zodi aime ta régularité !",
    "Récompense récupérée : la série continue !",
    "Zodi valide ta présence du jour."
  ],
  lottery: [
    "Le tirage a parlé ! Zodi annonce le grand gagnant.",
    "Roulement de tambour... Zodi a tiré le nom du gagnant !"
  ],
  raid: [
    "Le boss est tombé ! Zodi salue les courageux combattants.",
    "Victoire du raid ! Zodi racontera cette bataille longtemps."
  ],
  podium: [
    "Le tournoi est terminé, Zodi félicite le podium !",
    "Podium annoncé ! Zodi applaudit les meilleurs joueurs."
  ],
  quizWin: [
    "Bonne réponse ! Zodi est impressionné par ta culture.",
    "Exact ! Zodi hoche la tête d'un air savant.",
    "Bravo, Zodi n'aurait pas dit mieux."
  ],
  quizLose: [
    "Raté ! Zodi te donne un indice pour la prochaine.",
    "Pas tout à fait... Zodi garde la réponse pour lui.",
    "Presque ! Réessaie, Zodi croit en toi."
  ]
};

function pickZodiComment(kind, random = Math.random) {
  const list = ZODI_COMMENTS[kind] || ZODI_COMMENTS.win;
  return list[Math.floor(random() * list.length)] || "";
}

// ---------- Morpion ----------
const TTT_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

function tttNewBoard() {
  return Array(9).fill(null);
}

function tttWinner(board) {
  for (const [a, b, c] of TTT_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return board.every(Boolean) ? "draw" : null;
}

function tttBotMove(board, bot = "O", human = "X", random = Math.random) {
  const empty = board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  if (!empty.length) return -1;
  for (const i of empty) {
    const copy = board.slice();
    copy[i] = bot;
    if (tttWinner(copy) === bot) return i;
  }
  for (const i of empty) {
    const copy = board.slice();
    copy[i] = human;
    if (tttWinner(copy) === human) return i;
  }
  if (board[4] === null) return 4;
  const corners = [0, 2, 6, 8].filter((i) => board[i] === null);
  if (corners.length) return corners[Math.floor(random() * corners.length)];
  return empty[Math.floor(random() * empty.length)];
}

// ---------- Puissance 4 ----------
const P4_ROWS = 6;
const P4_COLS = 7;

function p4NewBoard() {
  return Array.from({ length: P4_ROWS }, () => Array(P4_COLS).fill(null));
}

function p4Drop(board, col, symbol) {
  if (col < 0 || col >= P4_COLS) return -1;
  for (let row = P4_ROWS - 1; row >= 0; row--) {
    if (!board[row][col]) {
      board[row][col] = symbol;
      return row;
    }
  }
  return -1;
}

function p4Winner(board, symbol = null) {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  const cellAt = (r, c) => (r >= 0 && r < P4_ROWS && c >= 0 && c < P4_COLS ? board[r][c] : null);
  for (let r = 0; r < P4_ROWS; r++) {
    for (let c = 0; c < P4_COLS; c++) {
      const sym = cellAt(r, c);
      if (!sym || (symbol && sym !== symbol)) continue;
      for (const [dr, dc] of dirs) {
        let count = 1;
        for (let k = 1; k < 4; k++) {
          if (cellAt(r + dr * k, c + dc * k) === sym) count++;
          else break;
        }
        if (count >= 4) return sym;
      }
    }
  }
  const full = board.every((row) => row.every(Boolean));
  return full ? "draw" : null;
}

function p4BotMove(board, bot = "O", human = "X", random = Math.random) {
  const valid = [];
  for (let c = 0; c < P4_COLS; c++) if (!board[0][c]) valid.push(c);
  if (!valid.length) return -1;
  const winsWith = (col, sym) => {
    const copy = board.map((row) => row.slice());
    if (p4Drop(copy, col, sym) < 0) return false;
    return p4Winner(copy, sym) === sym;
  };
  for (const c of valid) if (winsWith(c, bot)) return c;
  for (const c of valid) if (winsWith(c, human)) return c;
  const weights = { 3: 6, 2: 3, 4: 3, 1: 2, 5: 2, 0: 1, 6: 1 };
  const entries = valid.map((c) => ({ c, weight: weights[c] || 1 }));
  const picked = weightedPick(entries);
  if (picked && random() < 0.8) return picked.c;
  return valid[Math.floor(random() * valid.length)];
}

// ---------- Blackjack ----------
const BJ_SUITS = ["♠", "♥", "♦", "♣"];
const BJ_RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const BJ_MAX_PLAYERS = 5;
const BJ_DEALER_STAND = 17;
const BJ_MIN_BET = 10;
const BJ_MAX_BET = 100;
const BJ_NATURAL_RATE = 1.5;

function bjCreateDeck(random = Math.random) {
  const deck = [];
  for (const suit of BJ_SUITS) {
    for (const rank of BJ_RANKS) deck.push({ rank, suit });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function bjDraw(deck) {
  return Array.isArray(deck) && deck.length ? deck.pop() : null;
}

function bjCardLabel(card) {
  return card && card.rank ? `${card.rank}${card.suit || ""}` : "?";
}

function bjHandTotal(hand) {
  let total = 0;
  let aces = 0;
  for (const card of (Array.isArray(hand) ? hand : [])) {
    const rank = String(card?.rank || "").toUpperCase();
    if (rank === "A") {
      total += 11;
      aces += 1;
    } else if (rank === "K" || rank === "Q" || rank === "J") {
      total += 10;
    } else {
      total += Number.parseInt(rank, 10) || 0;
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return total;
}

function bjIsNatural(hand) {
  return Array.isArray(hand) && hand.length === 2 && bjHandTotal(hand) === 21;
}

function bjCardValue(card) {
  const rank = String(card?.rank || "").toUpperCase();
  if (rank === "A") return 11;
  if (rank === "K" || rank === "Q" || rank === "J") return 10;
  return Number.parseInt(rank, 10) || 0;
}

// Séparer : 2 cartes de même valeur (A+A, 10+figure, paire).
function bjCanSplit(cards) {
  return Array.isArray(cards) && cards.length === 2 && bjCardValue(cards[0]) === bjCardValue(cards[1]);
}

// Assurance : la moitié de la mise initiale.
function bjInsuranceAmount(bet) {
  return Math.floor(Math.max(0, Math.floor(Number(bet) || 0)) / 2);
}

function bjFormatHand(hand, hideHole = false) {
  if (!Array.isArray(hand) || !hand.length) return "Aucune carte";
  return hand.map((card, index) => (hideHole && index > 0 ? "🎴" : bjCardLabel(card))).join(" ");
}

// Affichage visuel de la table : chaque carte devient un emoji de carte à jouer.
const BJ_CARD_BACK = "\u{1F0A0}";
const BJ_SUIT_BASES = { "♠": 0x1f0a0, "♥": 0x1f0b0, "♦": 0x1f0c0, "♣": 0x1f0d0 };
const BJ_RANK_OFFSETS = { A: 0x01, "2": 0x02, "3": 0x03, "4": 0x04, "5": 0x05, "6": 0x06, "7": 0x07, "8": 0x08, "9": 0x09, "10": 0x0a, J: 0x0b, Q: 0x0d, K: 0x0e };

function bjCardEmoji(card) {
  const offset = BJ_RANK_OFFSETS[String(card?.rank || "").toUpperCase()];
  const base = BJ_SUIT_BASES[card?.suit];
  if (!offset || !base) return BJ_CARD_BACK;
  return String.fromCodePoint(base + offset);
}

function bjFormatHandEmoji(hand, hideHole = false) {
  if (!Array.isArray(hand) || !hand.length) return `${BJ_CARD_BACK} ${BJ_CARD_BACK}`;
  return hand.map((card, index) => (hideHole && index > 0 ? BJ_CARD_BACK : bjCardEmoji(card))).join(" ");
}

// Résultat d'une main : "natural", "win", "push", "bust" ou "loss".
// playerNatural : true/false pour forcer (après séparation, un 21 en 2 cartes n'est pas un blackjack).
function bjOutcome(playerHand, dealerHand, options = {}) {
  const playerTotal = bjHandTotal(playerHand);
  const dealerTotal = bjHandTotal(dealerHand);
  const playerNatural = options && options.playerNatural !== undefined && options.playerNatural !== null
    ? Boolean(options.playerNatural)
    : bjIsNatural(playerHand);
  const dealerNatural = bjIsNatural(dealerHand);
  if (playerTotal > 21) return "bust";
  if (playerNatural && dealerNatural) return "push";
  if (playerNatural) return "natural";
  if (dealerNatural) return "loss";
  if (dealerTotal > 21 || playerTotal > dealerTotal) return "win";
  if (playerTotal === dealerTotal) return "push";
  return "loss";
}

// Gain net d'une main selon la mise : naturel +1,5x, victoire +1x, égalité 0, perdu -1x.
function bjProfit(bet, outcome) {
  const stake = Math.max(0, Math.floor(Number(bet) || 0));
  if (outcome === "natural") return Math.floor(stake * BJ_NATURAL_RATE);
  if (outcome === "win") return stake;
  if (outcome === "push") return 0;
  if (outcome === "surrender") return -Math.ceil(stake / 2);
  return -stake;
}

// Total rendu au joueur après la main (mise comprise).
function bjPayout(bet, outcome) {
  const stake = Math.max(0, Math.floor(Number(bet) || 0));
  return Math.max(0, stake + bjProfit(stake, outcome));
}

// Validation d'une mise. Retourne un message d'erreur ou null.
function bjBetError(bet, available) {
  const amount = Number(bet);
  if (!Number.isFinite(amount) || !Number.isInteger(amount)) return "❌ La mise doit être un nombre entier de Memocoins.";
  if (amount < BJ_MIN_BET) return `❌ La mise minimum est de ${BJ_MIN_BET} Memocoins.`;
  if (amount > BJ_MAX_BET) return `❌ La mise maximum est de ${BJ_MAX_BET} Memocoins.`;
  if (amount > Math.max(0, Math.floor(Number(available) || 0))) return "❌ Tu n'as pas assez de Memocoins pour cette mise.";
  return null;
}

// Le croupier tire jusqu'à 17 (sauf blackjack naturel déjà servi).
function bjDealerPlay(dealerHand, deck) {
  const hand = Array.isArray(dealerHand) ? dealerHand.slice() : [];
  const rest = Array.isArray(deck) ? deck.slice() : [];
  if (!bjIsNatural(hand)) {
    while (bjHandTotal(hand) < BJ_DEALER_STAND && rest.length) {
      const card = rest.pop();
      if (card) hand.push(card);
    }
  }
  return { dealerHand: hand, deck: rest };
}

// ---------- Pendu ----------
const HANGMAN_MAX_ERRORS = 6;
const HANGMAN_WORDS = [
  { word: "MINECRAFT", cat: "Jeu vidéo" },
  { word: "DIAMANT", cat: "Minecraft" },
  { word: "OBSIDIENNE", cat: "Minecraft" },
  { word: "PIOCHES", cat: "Minecraft" },
  { word: "NETHERITE", cat: "Minecraft" },
  { word: "CREEPER", cat: "Minecraft" },
  { word: "POKEBALL", cat: "Pokémon" },
  { word: "PIKACHU", cat: "Pokémon" },
  { word: "DONJON", cat: "Jeu" },
  { word: "MEMOCOIN", cat: "ZodiBot" },
  { word: "LOTERIE", cat: "Jeu" },
  { word: "CHATEAU", cat: "Lieu" },
  { word: "ORDINATEUR", cat: "Objet" },
  { word: "GUITARE", cat: "Instrument" },
  { word: "MONTAGNE", cat: "Nature" },
  { word: "RIVIERE", cat: "Nature" },
  { word: "FORET", cat: "Nature" },
  { word: "OCEAN", cat: "Nature" },
  { word: "PLANETE", cat: "Espace" },
  { word: "ETOILE", cat: "Espace" },
  { word: "FUSEE", cat: "Espace" },
  { word: "DRAGON", cat: "Créature" },
  { word: "CHEVALIER", cat: "Personnage" },
  { word: "SORCIER", cat: "Personnage" },
  { word: "FROMAGE", cat: "Nourriture" },
  { word: "CHOCOLAT", cat: "Nourriture" },
  { word: "CROISSANT", cat: "Nourriture" },
  { word: "BANANE", cat: "Fruit" },
  { word: "FRAISE", cat: "Fruit" },
  { word: "CITROUILLE", cat: "Fruit" },
  { word: "VOITURE", cat: "Transport" },
  { word: "BATEAU", cat: "Transport" },
  { word: "AVION", cat: "Transport" },
  { word: "MUSIQUE", cat: "Art" },
  { word: "CINEMA", cat: "Art" },
  { word: "PEINTURE", cat: "Art" },
  { word: "VACANCES", cat: "Vie" },
  { word: "SOLEIL", cat: "Nature" },
  { word: "TONNERRE", cat: "Météo" },
  { word: "ARCENCIEL", cat: "Météo" }
];

function pickHangmanWord(random = Math.random) {
  return HANGMAN_WORDS[Math.floor(random() * HANGMAN_WORDS.length)];
}

function hangmanMask(word, guessed) {
  const letters = new Set(Array.from(guessed || []));
  return String(word || "")
    .split("")
    .map((ch) => (letters.has(ch) ? ch : "▫️"))
    .join(" ");
}

function hangmanReward(wrongCount) {
  if (wrongCount <= 1) return 250;
  if (wrongCount <= 3) return 150;
  return 100;
}

// ---------- Devinettes de Zodi (réponses locales) ----------
const QUIZ_BANK = [
  { q: "Quelle est la capitale de la France ?", answers: ["paris"], hint: "On l'appelle la Ville Lumière." },
  { q: "Combien de côtés a un hexagone ?", answers: ["6", "six"], hint: "Comme les faces d'un dé classique." },
  { q: "Quel est le plus grand océan du monde ?", answers: ["pacifique", "ocean pacifique"], hint: "Il sépare l'Asie de l'Amérique." },
  { q: "Dans Minecraft, quel outil faut-il au minimum pour miner le diamant ?", answers: ["pioche en fer", "pioche fer", "pioche en diamant", "pioche diamant", "pioche en netherite", "pioche netherite"], hint: "La pioche en pierre ne suffit pas." },
  { q: "Combien de cases a un échiquier ?", answers: ["64", "soixante quatre"], hint: "8 lignes sur 8 colonnes." },
  { q: "Quel animal est le plus grand du monde ?", answers: ["baleine", "baleine bleue", "la baleine bleue"], hint: "Il vit dans l'océan." },
  { q: "Combien de joueurs compte une équipe de football sur le terrain ?", answers: ["11", "onze"], hint: "Un gardien et dix joueurs." },
  { q: "Quel est le symbole chimique de l'or ?", answers: ["au"], hint: "Deux lettres, comme dans 'aurum'." },
  { q: "En quelle année l'Homme a-t-il marché sur la Lune ?", answers: ["1969", "en 1969"], hint: "À la fin des années 60." },
  { q: "Quel est le plus long fleuve de France ?", answers: ["loire", "la loire"], hint: "Il traverse Orléans et Nantes." },
  { q: "Combien de jours compte une année bissextile ?", answers: ["366", "trois cent soixante six"], hint: "Un jour de plus que d'habitude." },
  { q: "Quel est le pays du Soleil Levant ?", answers: ["japon", "le japon"], hint: "Sa capitale est Tokyo." },
  { q: "Dans Minecraft, combien d'obsidienne faut-il au minimum pour un portail du Nether ?", answers: ["10", "dix"], hint: "Un cadre de 4 sur 5 sans les coins." },
  { q: "Dans Pokémon, comment s'appelle l'évolution de Pikachu ?", answers: ["raichu"], hint: "Il a une longue queue fine." },
  { q: "Quelle planète est la plus proche du Soleil ?", answers: ["mercure"], hint: "Elle est aussi la plus petite." },
  { q: "Combien de lettres compte l'alphabet français ?", answers: ["26", "vingt six"], hint: "De A à Z." },
  { q: "Quel instrument possède 88 touches ?", answers: ["piano", "le piano"], hint: "Noir et blanc." },
  { q: "Quelle est la monnaie du Japon ?", answers: ["yen", "le yen"], hint: "Trois lettres." },
  { q: "Que devient l'eau à 0 degré Celsius ?", answers: ["glace", "de la glace", "elle gele", "elle se transforme en glace"], hint: "Elle se solidifie." },
  { q: "Combien de pièces y a-t-il sur un échiquier au début d'une partie ?", answers: ["32", "trente deux"], hint: "16 par joueur." },
  { q: "Quel est le nom de notre galaxie ?", answers: ["voie lactee", "la voie lactee"], hint: "On peut la voir comme une traînée blanche dans le ciel." },
  { q: "Combien de secondes y a-t-il dans une minute ?", answers: ["60", "soixante"], hint: "Comme les minutes dans une heure." },
  { q: "Quel liquide rouge circule dans le corps humain ?", answers: ["sang", "le sang"], hint: "Il transporte l'oxygène." },
  { q: "Dans ZodiBot, quelle monnaie virtuelle sert à jouer ?", answers: ["memocoin", "memocoins", "les memocoins"], hint: "Son nom ressemble à celui du bot." }
];

function normalizeQuizAnswer(text) {
  return normalizeText(text)
    .replace(/^(la|le|les|l|un|une|des|du|de|en)\s+/, "")
    .trim();
}

function checkQuizAnswer(question, answer) {
  const given = normalizeQuizAnswer(answer);
  if (!given) return false;
  const accepted = question.answers.map((a) => normalizeQuizAnswer(a));
  if (accepted.includes(given)) return true;
  return accepted.some((a) => a.length >= 4 && (given.includes(a) || a.includes(given)));
}

// ---------- Aide au magasin : catalogue pour la recherche ----------
const SHOP_CATALOG = [
  { name: "Reset attente Slotomania", price: "34 500 Memocoins", cat: "jeux_argent", catLabel: "Jeux d'argent" },
  { name: "Reset attente Casino", price: "34 500 Memocoins", cat: "jeux_argent", catLabel: "Jeux d'argent" },
  { name: "Reset attente vol", price: "45 000 Memocoins", cat: "jeux_argent", catLabel: "Jeux d'argent" },
  { name: "Reset attente roulette", price: "755 000 Memocoins", cat: "jeux_argent", catLabel: "Jeux d'argent" },
  { name: "Protection de vol", price: "150 000 Memocoins", cat: "memocoin", catLabel: "Memocoin" },
  { name: "Protection anti-police", price: "800 000 000 Memocoins", cat: "memocoin", catLabel: "Memocoin" },
  { name: "Reset vol", price: "45 000 Memocoins", cat: "memocoin", catLabel: "Memocoin" },
  { name: "Bois x20", price: "25 émeraudes", cat: "minecraft", catLabel: "Minecraft" },
  { name: "Pierre x20", price: "40 émeraudes", cat: "minecraft", catLabel: "Minecraft" },
  { name: "Charbon x10", price: "75 émeraudes", cat: "minecraft", catLabel: "Minecraft" },
  { name: "Minerai de fer x8", price: "110 émeraudes", cat: "minecraft", catLabel: "Minecraft" },
  { name: "Obsidienne x1", price: "180 émeraudes", cat: "minecraft", catLabel: "Minecraft" },
  { name: "Perle de l'End x1", price: "240 émeraudes", cat: "minecraft", catLabel: "Minecraft" },
  { name: "Bâton de blaze x1", price: "320 émeraudes", cat: "minecraft", catLabel: "Minecraft" },
  { name: "Potion x1", price: "900 Pokédollars", cat: "pokemon", catLabel: "Pokémon" },
  { name: "Pack soin x3", price: "2 400 Pokédollars", cat: "pokemon", catLabel: "Pokémon" },
  { name: "Rappel x1", price: "5 000 Pokédollars", cat: "pokemon", catLabel: "Pokémon" },
  { name: "Pokéball x1", price: "700 Pokédollars", cat: "pokemon", catLabel: "Pokémon" },
  { name: "Superball x1", price: "1 400 Pokédollars", cat: "pokemon", catLabel: "Pokémon" },
  { name: "Hyperball x1", price: "2 500 Pokédollars", cat: "pokemon", catLabel: "Pokémon" },
  { name: "Sombreball x1", price: "3 200 Pokédollars", cat: "pokemon", catLabel: "Pokémon" },
  { name: "Masterball x1", price: "15 000 Pokédollars", cat: "pokemon", catLabel: "Pokémon" },
  { name: "Bouclier donjon x1", price: "30 pièces d'or", cat: "donjon", catLabel: "Donjon" },
  { name: "Ration de secours x1", price: "5 pièces d'or", cat: "donjon", catLabel: "Donjon" },
  { name: "Pierre de résurrection x1", price: "90 pièces d'or", cat: "donjon", catLabel: "Donjon" },
  { name: "Kit de soin x1", price: "120 pièces d'argent", cat: "zombie", catLabel: "Zombie" },
  { name: "Plaque d'armure x1", price: "260 pièces d'argent", cat: "zombie", catLabel: "Zombie" },
  { name: "Antidote x1", price: "340 pièces d'argent", cat: "zombie", catLabel: "Zombie" }
];

const SHOP_CATEGORY_LABELS = {
  jeux_argent: "Jeux d'argent",
  memocoin: "Memocoin",
  minecraft: "Minecraft",
  pokemon: "Pokémon",
  donjon: "Donjon",
  zombie: "Zombie"
};

function searchShopCatalog(query) {
  const needle = normalizeText(query);
  if (!needle) return [];
  const terms = needle.split(" ").filter(Boolean);
  return SHOP_CATALOG.filter((item) => {
    const hay = normalizeText(`${item.name} ${item.catLabel} ${item.cat} ${item.price}`);
    return terms.every((t) => hay.includes(t));
  });
}

// Salon où publier les annonces de jeux (loterie, tournois, raid) : salon texte dont le nom
// contient « jeux » et « zodi » ou « bot » (ex. « 🎮・Jeux・Zodi・Bot »), sinon le premier
// salon texte dont le nom contient « jeux ».
function pickAnnouncementChannel(channels) {
  const list = Array.isArray(channels) ? channels.filter((c) => c && typeof c.name === "string") : [];
  const has = (c, re) => re.test(c.name.toLowerCase());
  return list.find((c) => has(c, /jeux/) && has(c, /zodi|bot/)) || list.find((c) => has(c, /jeux/)) || null;
}

module.exports = {
  parisParts,
  pickAnnouncementChannel,
  parisDayKey,
  parisMonthKey,
  parisWeekKey,
  getMsUntilNextParisMidnight,
  getNextSundayTimestamp,
  isSundayAfter,
  formatShortDuration,
  hashString,
  pickRandom,
  weightedPick,
  normalizeText,
  progressBar,
  DAILY_BASE_REWARD,
  dailyReward,
  QUEST_POOL,
  getQuestById,
  getDailyQuests,
  ACHIEVEMENTS,
  getAchievementById,
  LOTTERY_TICKET_PRICE,
  LOTTERY_BULK_COUNT,
  LOTTERY_BULK_PRICE,
  totalTickets,
  pickLotteryWinner,
  TOURNAMENT_REWARDS,
  POKEMON_TOURNAMENT_REWARDS,
  buildPodium,
  RAID_BOSSES,
  RAID_ATTACK_COOLDOWN_MS,
  RAID_PARTICIPATION_REWARD,
  RAID_TOP_BONUS,
  computeRaidDamage,
  computeRaidRewards,
  SEASONAL_GIFTS,
  getSeasonalEvent,
  describeNextSeasonalEvent,
  getSeasonalGift,
  pickZodiComment,
  tttNewBoard,
  tttWinner,
  tttBotMove,
  p4NewBoard,
  p4Drop,
  p4Winner,
  p4BotMove,
  P4_ROWS,
  P4_COLS,
  BJ_MAX_PLAYERS,
  BJ_MIN_BET,
  BJ_MAX_BET,
  bjCreateDeck,
  bjDraw,
  bjCardLabel,
  bjHandTotal,
  bjIsNatural,
  bjCardValue,
  bjCanSplit,
  bjInsuranceAmount,
  bjFormatHand,
  BJ_CARD_BACK,
  bjCardEmoji,
  bjFormatHandEmoji,
  bjOutcome,
  bjProfit,
  bjPayout,
  bjBetError,
  bjDealerPlay,
  HANGMAN_MAX_ERRORS,
  HANGMAN_WORDS,
  pickHangmanWord,
  hangmanMask,
  hangmanReward,
  QUIZ_BANK,
  normalizeQuizAnswer,
  checkQuizAnswer,
  SHOP_CATALOG,
  SHOP_CATEGORY_LABELS,
  searchShopCatalog
};
