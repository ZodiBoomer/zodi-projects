// ==========================
// ZodiBot — Nouveautés (activités, jeux, communauté, confort)
// Module branché sur index.js via createFeatures(ctx).
// ==========================
const fs = require("fs");
const path = require("path");
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
} = require("discord.js");
const L = require("./logic");

const FEATURES_VERSION = 1;
const JOB_INTERVAL_MS = 2 * 60 * 1000;
const BACKUP_CHECK_INTERVAL_MS = 15 * 60 * 1000;
const BACKUP_EVERY_MS = 6 * 60 * 60 * 1000;
const BACKUP_KEEP = 12;

// Jeux activables / désactivables par l'admin depuis le menu Admin.
const GAME_TOGGLES = [
  { key: "minecraft", label: "Minecraft", match: (id) => id === "jeu_minecraft" || id.startsWith("mc_") },
  { key: "pokemon", label: "Pokémon", match: (id) => id === "jeu_pokemon" || id.startsWith("pk_") },
  { key: "donjon", label: "Donjon", match: (id) => id === "jeu_dongon" || id.startsWith("dg_") },
  { key: "zombie", label: "Apocalypse Zombie", match: (id) => id === "jeu_apocalipse_zombi" || id.startsWith("zb_") },
  { key: "blackjack", label: "Blackjack", match: (id) => id === "feat_blackjack" || id.startsWith("feat_bj_") || id.startsWith("feat_modal_bj") },
  { key: "roulette", label: "Roulette", match: (id) => id === "jeu_roulette" || id.startsWith("roulette_") },
  { key: "slot", label: "Slotomania", match: (id) => id === "jeu_slotomania" || id.startsWith("slot_") },
  { key: "casino", label: "Casino", match: (id) => id === "jeu_casino" || id.startsWith("casino_") },
  { key: "hasard", label: "Dés et Pile ou face", match: (id) => id === "menu_hasard" || id === "game_dice" || id === "coin_menu" || id.startsWith("dice_") || id.startsWith("coin_") },
  { key: "calc", label: "Calcul", match: (id) => id === "jeu_calcule" || id.startsWith("cnum_") || id.startsWith("cop_") || id.startsWith("cpar_") || ["cback", "cclear", "ceval"].includes(id) },
  { key: "horoscope", label: "Horoscope", match: (id) => id === "jeu_horoscope" || id.startsWith("horoscope_") },
  { key: "morpion", label: "Morpion", match: (id) => id.startsWith("feat_ttt") },
  { key: "p4", label: "Puissance 4", match: (id) => id.startsWith("feat_p4") },
  { key: "pendu", label: "Pendu", match: (id) => id.startsWith("feat_hangman") || id.startsWith("feat_modal_hangman") },
  { key: "quiz", label: "Devinette Zodi", match: (id) => id.startsWith("feat_quiz") || id.startsWith("feat_modal_quiz") },
  { key: "lottery", label: "Loterie", match: (id) => id.startsWith("feat_lottery") },
  { key: "raid", label: "Raid de boss", match: (id) => id.startsWith("feat_raid") }
];

const TOGGLE_SKIP_PREFIXES = ["feat_open_", "feat_admin_", "feat_toggle_", "feat_help", "feat_modal_shop", "feat_shop_"];

module.exports = function createFeatures(ctx) {
  const dataFilePath = ctx.getDataFilePath();
  const dataDir = path.dirname(dataFilePath);
  const featuresFile = path.join(dataDir, "features_data.json");
  const backupDir = path.join(dataDir, "backups");

  // ---------- État global des nouveautés ----------
  function defaultState() {
    return {
      version: FEATURES_VERSION,
      lottery: { weekKey: null, tickets: {}, pot: 0, drawn: false, last: null },
      tournament: { weekKey: null, settled: false, last: null },
      pokemonTournament: { weekKey: null, settled: false, last: null },
      raid: { weekKey: null, index: -1, bossName: "🐉 Dragonnet", maxHp: 1500, hp: 1500, damage: {}, defeated: false, defeatedAt: 0, rewards: null },
      toggles: {},
      backups: { lastAt: 0, lastName: null }
    };
  }

  function normalizeState(raw) {
    const base = defaultState();
    if (!raw || typeof raw !== "object") return base;
    const out = { ...base, ...raw };
    out.lottery = { ...base.lottery, ...(raw.lottery || {}) };
    out.lottery.tickets = raw.lottery && typeof raw.lottery.tickets === "object" && raw.lottery.tickets ? raw.lottery.tickets : {};
    out.tournament = { ...base.tournament, ...(raw.tournament || {}) };
    out.pokemonTournament = { ...base.pokemonTournament, ...(raw.pokemonTournament || {}) };
    out.raid = { ...base.raid, ...(raw.raid || {}) };
    out.raid.damage = raw.raid && typeof raw.raid.damage === "object" && raw.raid.damage ? raw.raid.damage : {};
    out.toggles = raw.toggles && typeof raw.toggles === "object" && raw.toggles ? raw.toggles : {};
    out.backups = { ...base.backups, ...(raw.backups || {}) };
    return out;
  }

  function loadState() {
    try {
      if (fs.existsSync(featuresFile)) {
        return normalizeState(JSON.parse(fs.readFileSync(featuresFile, "utf8")));
      }
    } catch (e) {
      console.error("features: lecture features_data.json impossible:", e?.message || e);
    }
    return defaultState();
  }

  let state = loadState();

  function saveState() {
    try {
      fs.writeFileSync(featuresFile, JSON.stringify(state, null, 2), "utf8");
    } catch (e) {
      console.error("features: sauvegarde features_data.json impossible:", e?.message || e);
    }
  }

  // ---------- État par joueur (stocké dans data.json avec le joueur) ----------
  function getUserState(userId) {
    const user = ctx.getBalance(userId);
    if (!user.features || typeof user.features !== "object") user.features = {};
    const f = user.features;
    if (!f.daily || typeof f.daily !== "object") f.daily = { lastDay: null, streak: 0, bestStreak: 0 };
    if (!f.quests || typeof f.quests !== "object") f.quests = { dayKey: null, progress: {}, claimed: [] };
    if (!Array.isArray(f.quests.claimed)) f.quests.claimed = [];
    if (!f.quests.progress || typeof f.quests.progress !== "object") f.quests.progress = {};
    if (!f.ach || typeof f.ach !== "object") f.ach = {};
    if (!f.stats || typeof f.stats !== "object") f.stats = {};
    if (!f.stats.total || typeof f.stats.total !== "object") f.stats.total = {};
    if (!f.day || typeof f.day !== "object") f.day = { key: null, actions: 0, earned: 0 };
    if (!f.week || typeof f.week !== "object") f.week = { key: null, points: 0, pokemon: 0 };
    if (!f.month || typeof f.month !== "object") f.month = { key: null, points: 0 };
    if (!f.quiz || typeof f.quiz !== "object") f.quiz = { current: null, showHint: false };
    if (!f.event || typeof f.event !== "object") f.event = { dayKey: null };
    return f;
  }

  function previousParisDayKey(now = new Date()) {
    const p = L.parisParts(now);
    const prev = new Date(Date.UTC(p.year, p.month - 1, p.day - 1));
    return `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}-${String(prev.getUTCDate()).padStart(2, "0")}`;
  }

  function ensurePeriods(f, now = new Date()) {
    const dayKey = L.parisDayKey(now);
    const weekKey = L.parisWeekKey(now);
    const monthKey = L.parisMonthKey(now);
    if (f.day.key !== dayKey) f.day = { key: dayKey, actions: 0, earned: 0 };
    if (f.week.key !== weekKey) f.week = { key: weekKey, points: 0, pokemon: 0 };
    if (f.month.key !== monthKey) f.month = { key: monthKey, points: 0 };
    if (f.quests.dayKey !== dayKey) f.quests = { dayKey, progress: {}, claimed: [] };
  }

  // ---------- Communication ----------
  function announce(text) {
    try {
      Promise.resolve(ctx.sendAnnouncement(text)).catch(() => {});
    } catch (e) {}
  }

  async function notify(interaction, text) {
    try {
      if (interaction.deferred || interaction.replied) {
        return await interaction.followUp({ content: text, ephemeral: true });
      }
      return await interaction.reply({ content: text, ephemeral: true });
    } catch (e) {
      return null;
    }
  }

  async function notifyUnlocked(interaction, unlocked) {
    if (!Array.isArray(unlocked) || !unlocked.length) return;
    const text = unlocked.map((u) => `🏅 Succès débloqué : **${u.label}** (+${u.reward} Memocoins)`).join("\n");
    await notify(interaction, text);
  }

  async function show(interaction, view) {
    return interaction.update({ embeds: [view.embed], components: view.components || [] });
  }

  // ---------- Récompenses & succès ----------
  function grantMemocoins(userId, amount) {
    const safe = Math.floor(Number(amount) || 0);
    if (safe <= 0) return 0;
    ctx.addMemocoin(userId, safe);
    const f = getUserState(userId);
    ensurePeriods(f);
    f.day.earned = (f.day.earned || 0) + safe;
    ctx.saveData();
    return safe;
  }

  function checkAchievements(userId) {
    if (!userId) return [];
    const f = getUserState(userId);
    const total = ctx.getTotalMemocoin(userId);
    const unlocked = [];
    for (const def of L.ACHIEVEMENTS) {
      if (f.ach[def.id]) continue;
      let ok = false;
      try {
        ok = Boolean(def.check(f, total));
      } catch (e) {
        ok = false;
      }
      if (!ok) continue;
      f.ach[def.id] = Date.now();
      unlocked.push({ id: def.id, label: def.label, reward: def.reward });
    }
    if (unlocked.length) {
      const bonus = unlocked.reduce((sum, u) => sum + (Number(u.reward) || 0), 0);
      if (bonus > 0) ctx.addMemocoin(userId, bonus);
      ctx.saveData();
    }
    return unlocked;
  }

  // Enregistre une ou plusieurs actions suivies (quêtes, tournoi, succès).
  function trackAction(userId, keys, n = 1) {
    if (!userId) return [];
    const f = getUserState(userId);
    const now = new Date();
    ensurePeriods(f, now);
    const dayKey = L.parisDayKey(now);
    const list = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
    const count = Math.max(1, Math.floor(Number(n) || 1));
    const quests = L.getDailyQuests(dayKey);
    for (const key of list) {
      f.stats.total[key] = (f.stats.total[key] || 0) + count;
      f.day.actions = (f.day.actions || 0) + count;
      for (const q of quests) {
        if (q.track !== key) continue;
        if (f.quests.claimed.includes(q.id)) continue;
        f.quests.progress[q.id] = Math.min(q.target, (f.quests.progress[q.id] || 0) + count);
      }
    }
    f.week.points = (f.week.points || 0) + 10;
    if (list.includes("pokemon")) f.week.pokemon = (f.week.pokemon || 0) + count;
    f.month.points = (f.month.points || 0) + 10;
    ctx.saveData();
    return checkAchievements(userId);
  }

  // ---------- Tâches planifiées : loterie, tournois, raid ----------
  function createRaidState(weekKey, index) {
    const len = L.RAID_BOSSES.length;
    const safeIndex = ((Math.floor(Number(index) || 0) % len) + len) % len;
    const boss = L.RAID_BOSSES[safeIndex];
    return { weekKey, index: safeIndex, bossName: boss.name, maxHp: boss.hp, hp: boss.hp, damage: {}, defeated: false, defeatedAt: 0, rewards: null };
  }

  function drawLotteryCurrent() {
    const lot = state.lottery;
    const total = L.totalTickets(lot.tickets);
    const pot = Math.max(0, Math.floor(Number(lot.pot) || 0));
    let winnerId = null;
    if (total > 0 && pot > 0) {
      winnerId = L.pickLotteryWinner(lot.tickets);
      if (winnerId) {
        grantMemocoins(winnerId, pot);
        const f = getUserState(winnerId);
        f.stats.total.lottery_win = (f.stats.total.lottery_win || 0) + 1;
        ctx.saveData();
      }
    }
    lot.last = { weekKey: lot.weekKey, winnerId, amount: winnerId ? pot : 0, totalTickets: total, at: Date.now() };
    lot.drawn = true;
    lot.pot = 0;
    saveState();
    if (winnerId) {
      const comment = L.pickZodiComment("lottery");
      announce(`🎟️ **Loterie hebdomadaire** — ${comment}\n🏆 <@${winnerId}> remporte **${pot} Memocoins** avec ${lot.tickets[winnerId] || 0} ticket(s) sur ${total} en jeu.`);
      const unlocked = checkAchievements(winnerId);
      if (unlocked.length) {
        announce(`🏅 <@${winnerId}> débloque le succès **${unlocked.map((u) => u.label).join(", ")}**.`);
      }
    } else {
      announce("🎟️ **Loterie hebdomadaire** — Aucun ticket en jeu cette semaine. Pas de gagnant, nouvelle cagnotte lundi !");
    }
  }

  function collectWeeklyParticipants(field, weekKey) {
    const participants = [];
    for (const uid of ctx.getUserIds()) {
      try {
        const user = ctx.getBalance(uid);
        const week = user?.features?.week;
        if (week && week.key === weekKey && (Number(week[field]) || 0) > 0) {
          participants.push({ userId: uid, points: Number(week[field]) || 0 });
        }
      } catch (e) {}
    }
    return participants;
  }

  function settleTournament(weekKey, label, precomputedParticipants = null) {
    const participants = Array.isArray(precomputedParticipants) ? precomputedParticipants : collectWeeklyParticipants("points", weekKey);
    const podium = L.buildPodium(participants, L.TOURNAMENT_REWARDS);
    state.tournament.last = { weekKey, podium, at: Date.now() };
    state.tournament.settled = true;
    for (const entry of podium) {
      if (entry.reward > 0) grantMemocoins(entry.userId, entry.reward);
      const f = getUserState(entry.userId);
      f.stats.total.podium = (f.stats.total.podium || 0) + 1;
      ctx.saveData();
      checkAchievements(entry.userId);
    }
    saveState();
    if (!podium.length) return;
    const medals = ["🥇", "🥈", "🥉"];
    const lines = podium.map((p, i) => `${medals[i] || "•"} <@${p.userId}> — ${p.points} points (+${p.reward} Memocoins)`).join("\n");
    announce(`🏆 **${label || "Tournoi hebdomadaire"}** — ${L.pickZodiComment("podium")}\n${lines}`);
  }

  function settlePokemonTournament(weekKey, label, precomputedParticipants = null) {
    const participants = Array.isArray(precomputedParticipants) ? precomputedParticipants : collectWeeklyParticipants("pokemon", weekKey);
    const podium = L.buildPodium(participants, L.POKEMON_TOURNAMENT_REWARDS);
    state.pokemonTournament.last = { weekKey, podium, at: Date.now() };
    state.pokemonTournament.settled = true;
    for (const entry of podium) {
      if (entry.reward > 0) grantMemocoins(entry.userId, entry.reward);
      const f = getUserState(entry.userId);
      f.stats.total.podium = (f.stats.total.podium || 0) + 1;
      ctx.saveData();
      checkAchievements(entry.userId);
    }
    saveState();
    if (!podium.length) return;
    const medals = ["🥇", "🥈", "🥉"];
    const lines = podium.map((p, i) => `${medals[i] || "•"} <@${p.userId}> — ${p.points} combat(s) (+${p.reward} Memocoins)`).join("\n");
    announce(`🌎 **${label || "Tournoi de dresseurs Pokémon"}** — ${L.pickZodiComment("podium")}\n${lines}`);
  }

  function rolloverWeekly(now = new Date()) {
    const weekKey = L.parisWeekKey(now);
    let changed = false;
    if (state.lottery.weekKey !== weekKey) {
      const previous = state.lottery;
      if (previous.weekKey && !previous.drawn) {
        if (L.totalTickets(previous.tickets) > 0) drawLotteryCurrent();
        else previous.last = previous.last || null;
      }
      state.lottery = { weekKey, tickets: {}, pot: 0, drawn: false, last: state.lottery.last || null };
      changed = true;
    }
    // Instantané des classements AVANT toute récompense (les récompenses remettent
    // les compteurs de la semaine à zéro pour la nouvelle semaine).
    const pendingTournament = state.tournament.weekKey && !state.tournament.settled ? state.tournament.weekKey : null;
    const pendingPokemon = state.pokemonTournament.weekKey && !state.pokemonTournament.settled ? state.pokemonTournament.weekKey : null;
    const pointsSnapshot = pendingTournament ? collectWeeklyParticipants("points", pendingTournament) : null;
    const pokemonSnapshot = pendingPokemon ? collectWeeklyParticipants("pokemon", pendingPokemon) : null;
    if (state.tournament.weekKey !== weekKey) {
      if (pendingTournament) settleTournament(pendingTournament, "Tournoi de la semaine dernière", pointsSnapshot);
      state.tournament.weekKey = weekKey;
      state.tournament.settled = false;
      changed = true;
    }
    if (state.pokemonTournament.weekKey !== weekKey) {
      if (pendingPokemon) settlePokemonTournament(pendingPokemon, "Tournoi Pokémon de la semaine dernière", pokemonSnapshot);
      state.pokemonTournament.weekKey = weekKey;
      state.pokemonTournament.settled = false;
      changed = true;
    }
    if (state.raid.weekKey !== weekKey) {
      const nextIndex = Number.isFinite(Number(state.raid.index)) ? Number(state.raid.index) + 1 : 0;
      state.raid = createRaidState(weekKey, nextIndex);
      changed = true;
    }
    if (changed) saveState();
  }

  function runScheduledJobs() {
    const now = new Date();
    rolloverWeekly(now);
    if (!state.lottery.drawn && L.isSundayAfter(20, 0, now)) drawLotteryCurrent();
    if ((!state.tournament.settled || !state.pokemonTournament.settled) && L.isSundayAfter(20, 30, now)) {
      const pointsSnapshot = !state.tournament.settled ? collectWeeklyParticipants("points", state.tournament.weekKey) : null;
      const pokemonSnapshot = !state.pokemonTournament.settled ? collectWeeklyParticipants("pokemon", state.pokemonTournament.weekKey) : null;
      if (!state.tournament.settled) settleTournament(state.tournament.weekKey, "Tournoi hebdomadaire", pointsSnapshot);
      if (!state.pokemonTournament.settled) settlePokemonTournament(state.pokemonTournament.weekKey, "Tournoi de dresseurs Pokémon", pokemonSnapshot);
    }
  }

  // ---------- Sauvegarde automatique de data.json ----------
  function listBackups() {
    try {
      return fs.readdirSync(backupDir)
        .filter((name) => /^data-\d{8}-\d{4}\.json$/.test(name))
        .map((name) => {
          const full = path.join(backupDir, name);
          let mtime = 0;
          try { mtime = fs.statSync(full).mtimeMs; } catch (e) {}
          return { name, full, mtime };
        })
        .sort((a, b) => (a.name < b.name ? -1 : 1));
    } catch (e) {
      return [];
    }
  }

  function runBackupIfDue(force = false) {
    const now = Date.now();
    if (!force && state.backups.lastAt && now - state.backups.lastAt < BACKUP_EVERY_MS) return false;
    if (!fs.existsSync(dataFilePath)) return false;
    try {
      fs.mkdirSync(backupDir, { recursive: true });
      const p = L.parisParts(new Date(now));
      const stamp = `${p.year}${String(p.month).padStart(2, "0")}${String(p.day).padStart(2, "0")}-${String(p.hour).padStart(2, "0")}${String(p.minute).padStart(2, "0")}`;
      const name = `data-${stamp}.json`;
      fs.copyFileSync(dataFilePath, path.join(backupDir, name));
      const backups = listBackups();
      for (const old of backups.slice(0, Math.max(0, backups.length - BACKUP_KEEP))) {
        try { fs.unlinkSync(old.full); } catch (e) {}
      }
      state.backups.lastAt = now;
      state.backups.lastName = name;
      saveState();
      return true;
    } catch (e) {
      console.error("features: sauvegarde automatique impossible:", e?.message || e);
      return false;
    }
  }

  // ==========================
  // VUES
  // ==========================
  const navHub = () => new ButtonBuilder().setCustomId("feat_open_hub").setLabel("🔙 Retour").setStyle(ButtonStyle.Secondary);
  const navGames = () => new ButtonBuilder().setCustomId("feat_open_games").setLabel("🔙 Jeux").setStyle(ButtonStyle.Secondary);
  const navMain = () => new ButtonBuilder().setCustomId("feat_open_main").setLabel("🏠 Menu principal").setStyle(ButtonStyle.Secondary);
  const navAdmin = () => new ButtonBuilder().setCustomId("feat_open_admin").setLabel("🔙 Admin").setStyle(ButtonStyle.Secondary);

  function buildHubView(userId) {
    rolloverWeekly();
    const f = getUserState(userId);
    const now = new Date();
    ensurePeriods(f, now);
    const today = L.parisDayKey(now);
    const dailyDone = f.daily.lastDay === today;
    const quests = L.getDailyQuests(today);
    const claimable = quests.filter((q) => !f.quests.claimed.includes(q.id) && (f.quests.progress[q.id] || 0) >= q.target).length;
    const event = L.getSeasonalEvent(now);
    const lot = state.lottery;
    const raid = state.raid;

    const embed = new EmbedBuilder()
      .setTitle("🌟 Activités")
      .setColor(0x5865f2)
      .setDescription("Tout ce qui est nouveau : récompenses, quêtes, succès, jeux et événements communautaires.")
      .addFields(
        { name: "📅 Quotidien", value: dailyDone ? `✅ Déjà réclamé aujourd'hui\n🔥 Série : ${f.daily.streak || 0} jour(s)` : `🎁 Récompense à réclamer (+${L.dailyReward((f.daily.lastDay === previousParisDayKey(now) ? (f.daily.streak || 0) : 0) + 1)} Memocoins)`, inline: true },
        { name: "📜 Quêtes", value: claimable > 0 ? `🎁 ${claimable} récompense(s) à réclamer` : "En cours — voir les quêtes", inline: true },
        { name: "🏅 Succès", value: `${Object.keys(f.ach).length}/${L.ACHIEVEMENTS.length} débloqués`, inline: true },
        { name: "🎟️ Loterie", value: lot.drawn ? "Tirage effectué — nouvelle cagnotte lundi" : `Cagnotte : **${lot.pot || 0}** Memocoins\nTes tickets : ${lot.tickets[userId] || 0}`, inline: true },
        { name: "⚔️ Raid de boss", value: raid.defeated ? "💀 Boss vaincu — nouveau lundi" : `${raid.bossName}\n${L.progressBar(raid.hp, raid.maxHp, 8)} ${raid.hp}/${raid.maxHp} PV`, inline: true },
        { name: "🎉 Événement", value: event ? `${event.emoji} ${event.label} en cours` : "Aucun en cours", inline: true }
      );
    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_open_daily").setLabel("📅 Récompense du jour").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId("feat_open_quests").setLabel("📜 Quêtes").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("feat_open_achievements").setLabel("🏅 Succès").setStyle(ButtonStyle.Primary)
    );
    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_open_lottery").setLabel("🎟️ Loterie").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId("feat_open_raid").setLabel("⚔️ Raid de boss").setStyle(ButtonStyle.Danger)
    );
    const row3 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_open_tournament").setLabel("🏆 Tournoi").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("feat_open_event").setLabel("🎉 Événement").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("feat_open_summary").setLabel("📰 Résumé du jour").setStyle(ButtonStyle.Secondary)
    );
    const row4 = new ActionRowBuilder().addComponents(
      navMain()
    );
    return { embed, components: [row1, row2, row3, row4] };
  }

  function buildDailyView(userId, notice = "") {
    const f = getUserState(userId);
    const now = new Date();
    ensurePeriods(f, now);
    const today = L.parisDayKey(now);
    const claimed = f.daily.lastDay === today;
    const nextStreak = f.daily.lastDay === previousParisDayKey(now) ? (f.daily.streak || 0) + 1 : 1;
    const reward = L.dailyReward(nextStreak);
    const untilMidnight = L.getMsUntilNextParisMidnight(now);
    const embed = new EmbedBuilder()
      .setTitle("📅 Récompense du jour")
      .setColor(0x2ecc71)
      .setDescription((notice ? `${notice}\n\n` : "") + (claimed ? "✅ Tu as déjà réclamé ta récompense aujourd'hui." : "🎁 Ta récompense du jour t'attend !"))
      .addFields(
        { name: "🔥 Série actuelle", value: `${f.daily.streak || 0} jour(s)`, inline: true },
        { name: "🏆 Meilleure série", value: `${f.daily.bestStreak || 0} jour(s)`, inline: true },
        { name: "💰 Récompense", value: claimed ? `Prochaine : ${L.dailyReward((f.daily.streak || 0) + 1)} Memocoins` : `${reward} Memocoins`, inline: true },
        { name: "📆 Jours réclamés", value: String(f.stats.total.daily || 0), inline: true },
        { name: "⏳ Prochaine récompense", value: `Dans ${L.formatShortDuration(untilMidnight)}`, inline: true }
      )
      .setFooter({ text: "Reviens chaque jour : la série augmente la récompense (jusqu'à 900 Memocoins)." });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_daily_claim").setLabel("🎁 Réclamer").setStyle(ButtonStyle.Success).setDisabled(claimed),
      navHub()
    );
    return { embed, components: [row] };
  }

  async function handleDailyClaim(interaction, userId) {
    const f = getUserState(userId);
    const now = new Date();
    ensurePeriods(f, now);
    const today = L.parisDayKey(now);
    if (f.daily.lastDay === today) {
      await notify(interaction, "⏳ Tu as déjà réclamé ta récompense aujourd'hui. Reviens demain !");
      return show(interaction, buildDailyView(userId));
    }
    const streak = f.daily.lastDay === previousParisDayKey(now) ? (f.daily.streak || 0) + 1 : 1;
    const reward = L.dailyReward(streak);
    f.daily.lastDay = today;
    f.daily.streak = streak;
    f.daily.bestStreak = Math.max(f.daily.bestStreak || 0, streak);
    grantMemocoins(userId, reward);
    const unlocked = trackAction(userId, "daily");
    const zodi = L.pickZodiComment("daily");
    const notice = `🎉 +${reward} Memocoins ! Série : ${streak} jour(s).\n🤖 ${zodi}`;
    await show(interaction, buildDailyView(userId, notice));
    await notifyUnlocked(interaction, unlocked);
  }

  function buildQuestsView(userId, notice = "") {
    const f = getUserState(userId);
    const now = new Date();
    ensurePeriods(f, now);
    const today = L.parisDayKey(now);
    const quests = L.getDailyQuests(today);
    const lines = quests.map((q) => {
      const progress = Math.min(q.target, f.quests.progress[q.id] || 0);
      const done = progress >= q.target;
      const claimed = f.quests.claimed.includes(q.id);
      const stateText = claimed ? "✅ Réclamée" : done ? "🎁 À réclamer" : `${progress}/${q.target}`;
      return `${claimed || done ? "✅" : "▫️"} **${q.label}** — ${stateText} ${claimed ? "" : L.progressBar(progress, q.target, 8)}\n💰 +${q.reward} Memocoins`;
    });
    const claimable = quests.filter((q) => !f.quests.claimed.includes(q.id) && (f.quests.progress[q.id] || 0) >= q.target).length;
    const embed = new EmbedBuilder()
      .setTitle("📜 Quêtes journalières")
      .setColor(0x3498db)
      .setDescription((notice ? `${notice}\n\n` : "") + lines.join("\n\n") + `\n\n⏳ Nouvelles quêtes dans ${L.formatShortDuration(L.getMsUntilNextParisMidnight(now))}.`)
      .setFooter({ text: "Les parties jouées dans les jeux du bot font avancer les quêtes automatiquement." });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_quests_claim").setLabel("🎁 Réclamer les récompenses").setStyle(ButtonStyle.Success).setDisabled(claimable === 0),
      navHub()
    );
    return { embed, components: [row] };
  }

  async function handleQuestsClaim(interaction, userId) {
    const f = getUserState(userId);
    const now = new Date();
    ensurePeriods(f, now);
    const today = L.parisDayKey(now);
    const quests = L.getDailyQuests(today);
    let total = 0;
    let count = 0;
    const labels = [];
    for (const q of quests) {
      if (f.quests.claimed.includes(q.id)) continue;
      if ((f.quests.progress[q.id] || 0) < q.target) continue;
      f.quests.claimed.push(q.id);
      f.stats.total.quests = (f.stats.total.quests || 0) + 1;
      f.week.points = (f.week.points || 0) + 10;
      total += q.reward;
      count += 1;
      labels.push(q.label);
    }
    if (count === 0) {
      await notify(interaction, "⏳ Aucune quête terminée à réclamer pour l'instant.");
      return show(interaction, buildQuestsView(userId));
    }
    grantMemocoins(userId, total);
    ctx.saveData();
    const unlocked = checkAchievements(userId);
    const notice = `🎉 ${count} quête(s) réclamée(s) : +${total} Memocoins !\n(${labels.join(", ")})`;
    await show(interaction, buildQuestsView(userId, notice));
    await notifyUnlocked(interaction, unlocked);
  }

  function buildAchievementsView(userId) {
    const unlockedNow = checkAchievements(userId);
    const f = getUserState(userId);
    const done = L.ACHIEVEMENTS.filter((a) => f.ach[a.id]).length;
    const groups = [...new Set(L.ACHIEVEMENTS.map((a) => a.group))];
    const embed = new EmbedBuilder()
      .setTitle("🏅 Succès")
      .setColor(0xf1c40f)
      .setDescription(`${done}/${L.ACHIEVEMENTS.length} succès débloqués. Les succès rapportent des Memocoins automatiquement.` + (unlockedNow.length ? `\n\n🎉 Débloqué(s) maintenant : ${unlockedNow.map((u) => `**${u.label}** (+${u.reward})`).join(", ")}` : ""));
    for (const group of groups) {
      const lines = L.ACHIEVEMENTS.filter((a) => a.group === group).map((a) => `${f.ach[a.id] ? "✅" : "🔒"} **${a.label}** — ${a.desc} *(+${a.reward})*`);
      embed.addFields({ name: group, value: lines.join("\n").slice(0, 1024), inline: false });
    }
    const row = new ActionRowBuilder().addComponents(
      navHub()
    );
    return { embed, components: [row] };
  }

  // ---------- Classements ----------
  function collectLeaderboard(tab) {
    const now = new Date();
    const monthKey = L.parisMonthKey(now);
    const entries = [];
    for (const uid of ctx.getUserIds()) {
      try {
        const user = ctx.getBalance(uid);
        let score = 0;
        if (tab === "coins") {
          score = Math.floor((user.inventory || 0) + (user.bank || 0));
        } else if (tab === "minecraft") {
          const mc = user.minecraft || {};
          score = Math.floor((mc.diamonds || 0) * 10 + (mc.ancientDebris || 0) * 20 + (mc.emeralds || 0) * 5 + (mc.ironIngot || 0) * 3 + (mc.goldIngot || 0) * 4 + (mc.netheriteIngot || 0) * 50);
        } else if (tab === "donjon") {
          const dj = user.donjon || {};
          score = Math.floor((dj.wins || 0) * 10 + (dj.bestStreak || 0) * 5 + (dj.goldCoins || 0));
        } else if (tab === "pokemon") {
          const pk = user.pokemon || {};
          score = Math.floor((pk.wins || 0) * 10 + (pk.caughtCount || 0) * 5);
        } else if (tab === "month") {
          const month = user.features?.month;
          score = month && month.key === monthKey ? Math.floor(Number(month.points) || 0) : 0;
        }
        if (score > 0) entries.push({ userId: uid, score });
      } catch (e) {}
    }
    entries.sort((a, b) => b.score - a.score);
    return entries.slice(0, 10);
  }

  function buildLeaderboardView(userId, tab = "coins") {
    const tabs = {
      coins: { label: "💰 Memocoins", unit: "Memocoins" },
      minecraft: { label: "⛏️ Minecraft", unit: "points" },
      donjon: { label: "🧨 Donjon", unit: "points" },
      pokemon: { label: "🌎 Pokémon", unit: "points" },
      month: { label: "📅 Mois en cours", unit: "points" }
    };
    const safeTab = tabs[tab] ? tab : "coins";
    const entries = collectLeaderboard(safeTab);
    const medals = ["🥇", "🥈", "🥉"];
    const lines = entries.length
      ? entries.map((e, i) => `${medals[i] || `**${i + 1}.**`} <@${e.userId}> — ${e.score} ${tabs[safeTab].unit}`).join("\n")
      : "Aucun joueur classé pour l'instant.";
    const descriptions = {
      coins: "Fortune totale (inventaire + banque).",
      minecraft: "Score Minecraft : diamants, débris antiques, émeraudes, lingots d'or, de fer et de netherite.",
      donjon: "Score Donjon : victoires, meilleure série et pièces d'or.",
      pokemon: "Score Pokémon : victoires et Pokémon capturés.",
      month: "Points d'activité gagnés depuis le 1er du mois (10 points par action suivie)."
    };
    const embed = new EmbedBuilder()
      .setTitle(`🏆 Classements — ${tabs[safeTab].label}`)
      .setColor(0xf39c12)
      .setDescription(`${descriptions[safeTab]}\n\n${lines}`);
    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_open_lb_coins").setLabel("💰 Memocoins").setStyle(safeTab === "coins" ? ButtonStyle.Success : ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("feat_open_lb_minecraft").setLabel("⛏️ Minecraft").setStyle(safeTab === "minecraft" ? ButtonStyle.Success : ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("feat_open_lb_donjon").setLabel("🧨 Donjon").setStyle(safeTab === "donjon" ? ButtonStyle.Success : ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("feat_open_lb_pokemon").setLabel("🌎 Pokémon").setStyle(safeTab === "pokemon" ? ButtonStyle.Success : ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("feat_open_lb_month").setLabel("📅 Mois").setStyle(safeTab === "month" ? ButtonStyle.Success : ButtonStyle.Secondary)
    );
    const row2 = new ActionRowBuilder().addComponents(
      navHub()
    );
    return { embed, components: [row1, row2] };
  }

  // ---------- Loterie ----------
  function buildLotteryView(userId, notice = "") {
    rolloverWeekly();
    const lot = state.lottery;
    const now = new Date();
    const myTickets = lot.tickets[userId] || 0;
    const total = L.totalTickets(lot.tickets);
    const nextDraw = L.getNextSundayTimestamp(20, 0, now);
    let lastText = "Aucun tirage pour l'instant.";
    if (lot.last) {
      lastText = lot.last.winnerId
        ? `Semaine ${lot.last.weekKey} : <@${lot.last.winnerId}> a gagné ${lot.last.amount} Memocoins (${lot.last.totalTickets} ticket(s)).`
        : `Semaine ${lot.last.weekKey} : aucun gagnant.`;
    }
    const embed = new EmbedBuilder()
      .setTitle("🎟️ Loterie hebdomadaire")
      .setColor(0xe74c3c)
      .setDescription((notice ? `${notice}\n\n` : "") + "Un ticket coûte **250 Memocoins**. Tous les tickets achetés dans la semaine forment la cagnotte. Le tirage a lieu **chaque dimanche à 20h** (heure de Paris). Plus tu as de tickets, plus tu as de chances de gagner toute la cagnotte !")
      .addFields(
        { name: "💰 Cagnotte actuelle", value: `${lot.pot || 0} Memocoins`, inline: true },
        { name: "🎫 Tes tickets", value: String(myTickets), inline: true },
        { name: "📊 Tickets en jeu", value: String(total), inline: true },
        { name: "⏳ Prochain tirage", value: lot.drawn ? "Cette semaine : effectué" : `Dans ${L.formatShortDuration(nextDraw - now.getTime())}`, inline: true },
        { name: "🏆 Dernier résultat", value: lastText, inline: false }
      );
    const buyingClosed = lot.drawn;
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_lottery_buy_1").setLabel("🎟️ 1 ticket (250)").setStyle(ButtonStyle.Success).setDisabled(buyingClosed),
      new ButtonBuilder().setCustomId("feat_lottery_buy_5").setLabel("🎟️ 5 tickets (1 250)").setStyle(ButtonStyle.Primary).setDisabled(buyingClosed),
      navHub()
    );
    return { embed, components: [row] };
  }

  async function handleLotteryBuy(interaction, userId, count) {
    rolloverWeekly();
    const lot = state.lottery;
    if (lot.drawn) {
      await notify(interaction, "🎟️ Le tirage de cette semaine est terminé. La loterie rouvre lundi !");
      return show(interaction, buildLotteryView(userId));
    }
    const qty = count === 5 ? L.LOTTERY_BULK_COUNT : 1;
    const price = count === 5 ? L.LOTTERY_BULK_PRICE : L.LOTTERY_TICKET_PRICE;
    const spent = ctx.spendMemocoinInventoryThenBank(userId, price);
    if (!spent) {
      await notify(interaction, `❌ Il faut ${price} Memocoins pour acheter ${qty} ticket(s).`);
      return show(interaction, buildLotteryView(userId));
    }
    lot.tickets[userId] = (lot.tickets[userId] || 0) + qty;
    lot.pot = (lot.pot || 0) + spent;
    saveState();
    const unlocked = trackAction(userId, "lottery", qty);
    const notice = `🎟️ ${qty} ticket(s) acheté(s) pour ${spent} Memocoins. Tu as maintenant ${lot.tickets[userId]} ticket(s). Bonne chance !`;
    await show(interaction, buildLotteryView(userId, notice));
    await notifyUnlocked(interaction, unlocked);
  }

  // ---------- Tournois ----------
  function collectWeeklyRanking(field) {
    const weekKey = L.parisWeekKey(new Date());
    const entries = [];
    for (const uid of ctx.getUserIds()) {
      try {
        const user = ctx.getBalance(uid);
        const week = user?.features?.week;
        if (!week || week.key !== weekKey) continue;
        const points = Math.floor(Number(week[field]) || 0);
        if (points > 0) entries.push({ userId: uid, points });
      } catch (e) {}
    }
    entries.sort((a, b) => b.points - a.points);
    return entries.slice(0, 10);
  }

  function formatLastPodium(last, unit) {
    if (!last || !Array.isArray(last.podium) || !last.podium.length) return "Aucun podium pour l'instant.";
    const medals = ["🥇", "🥈", "🥉"];
    return `Semaine ${last.weekKey}\n` + last.podium.map((p, i) => `${medals[i] || "•"} <@${p.userId}> — ${p.points} ${unit} (+${p.reward})`).join("\n");
  }

  function buildTournamentView(userId, notice = "") {
    rolloverWeekly();
    const now = new Date();
    const ranking = collectWeeklyRanking("points");
    const lines = ranking.length ? ranking.map((e, i) => {
      const medals = ["🥇", "🥈", "🥉"];
      return `${medals[i] || `**${i + 1}.**`} <@${e.userId}> — ${e.points} points`;
    }).join("\n") : "Aucun point cette semaine. Joue pour prendre la tête !";
    const embed = new EmbedBuilder()
      .setTitle("🏆 Tournoi hebdomadaire")
      .setColor(0xf39c12)
      .setDescription((notice ? `${notice}\n\n` : "") + "Chaque action suivie rapportée par les nouveautés et les jeux du bot donne **10 points** (parties, Minecraft, donjon, Pokémon, zombie, morpion, loterie…). Le tournoi se termine **le dimanche à 20h30** (heure de Paris) et le podium est annoncé dans le salon.")
      .addFields(
        { name: "🎁 Récompenses", value: `🥇 ${L.TOURNAMENT_REWARDS[0]} Memocoins\n🥈 ${L.TOURNAMENT_REWARDS[1]} Memocoins\n🥉 ${L.TOURNAMENT_REWARDS[2]} Memocoins`, inline: false },
        { name: "📊 Classement de la semaine", value: lines.slice(0, 1024), inline: false },
        { name: "🏆 Dernier podium", value: formatLastPodium(state.tournament.last, "points").slice(0, 1024), inline: false },
        { name: "⏳ Fin du tournoi", value: state.tournament.settled ? "Terminé — nouveau tournoi lundi" : `Dans ${L.formatShortDuration(L.getNextSundayTimestamp(20, 30, now) - now.getTime())}`, inline: true }
      );
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_open_pk_tournament").setLabel("🌎 Tournoi Pokémon").setStyle(ButtonStyle.Primary),
      navHub()
    );
    return { embed, components: [row] };
  }

  function buildPokemonTournamentView(userId, notice = "") {
    rolloverWeekly();
    const now = new Date();
    const ranking = collectWeeklyRanking("pokemon");
    const lines = ranking.length ? ranking.map((e, i) => {
      const medals = ["🥇", "🥈", "🥉"];
      return `${medals[i] || `**${i + 1}.**`} <@${e.userId}> — ${e.points} combat(s)`;
    }).join("\n") : "Aucun combat Pokémon cette semaine.";
    const embed = new EmbedBuilder()
      .setTitle("🌎 Tournoi de dresseurs Pokémon")
      .setColor(0xe67e22)
      .setDescription((notice ? `${notice}\n\n` : "") + "Chaque combat Pokémon lancé cette semaine compte **1 point**. Le classement est figé **le dimanche à 20h30** (heure de Paris) et les trois meilleurs dresseurs sont récompensés.")
      .addFields(
        { name: "🎁 Récompenses", value: `🥇 ${L.POKEMON_TOURNAMENT_REWARDS[0]} Memocoins\n🥈 ${L.POKEMON_TOURNAMENT_REWARDS[1]} Memocoins\n🥉 ${L.POKEMON_TOURNAMENT_REWARDS[2]} Memocoins`, inline: false },
        { name: "📊 Classement de la semaine", value: lines.slice(0, 1024), inline: false },
        { name: "🏆 Dernier podium", value: formatLastPodium(state.pokemonTournament.last, "combat(s)").slice(0, 1024), inline: false },
        { name: "⏳ Fin du tournoi", value: state.pokemonTournament.settled ? "Terminé — nouveau tournoi lundi" : `Dans ${L.formatShortDuration(L.getNextSundayTimestamp(20, 30, now) - now.getTime())}`, inline: true }
      );
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("jeu_pokemon").setLabel("🌎 Pokémon").setStyle(ButtonStyle.Primary),
      navHub()
    );
    return { embed, components: [row] };
  }

  // ---------- Raid de boss ----------
  const raidCooldowns = new Map();

  function buildRaidView(userId, notice = "") {
    rolloverWeekly();
    const raid = state.raid;
    const entries = Object.entries(raid.damage || {})
      .map(([id, dmg]) => ({ userId: id, damage: Math.floor(Number(dmg) || 0) }))
      .filter((e) => e.damage > 0)
      .sort((a, b) => b.damage - a.damage);
    const myDamage = Math.floor(Number(raid.damage?.[userId]) || 0);
    const totalDamage = entries.reduce((sum, e) => sum + e.damage, 0);
    const topLines = entries.slice(0, 5).map((e, i) => {
      const medals = ["🥇", "🥈", "🥉"];
      return `${medals[i] || `**${i + 1}.**`} <@${e.userId}> — ${e.damage} dégâts`;
    }).join("\n") || "Personne n'a encore attaqué.";
    const cd = Math.max(0, (raidCooldowns.get(userId) || 0) - Date.now());
    const embed = new EmbedBuilder()
      .setTitle("⚔️ Raid de boss")
      .setColor(raid.defeated ? 0x2ecc71 : 0xe74c3c)
      .setDescription((notice ? `${notice}\n\n` : "") + (raid.defeated
        ? "💀 Le boss de cette semaine est vaincu ! Un nouveau boss arrive lundi."
        : "Attaque le boss commun avec les autres joueurs pour le faire tomber avant lundi. Chaque attaque a un temps de recharge de 8 secondes. Plus tu infliges de dégâts, plus ta part de la récompense est grande."))
      .addFields(
        { name: `${raid.bossName}`, value: `${L.progressBar(raid.hp, raid.maxHp, 12)}\n${Math.max(0, raid.hp)} / ${raid.maxHp} PV`, inline: false },
        { name: "💥 Tes dégâts", value: `${myDamage} (${totalDamage ? Math.round((myDamage / totalDamage) * 100) : 0} % du total)`, inline: true },
        { name: "🔥 Dégâts de l'équipe", value: String(totalDamage), inline: true },
        { name: "⏱️ Recharge", value: cd > 0 ? `${L.formatShortDuration(cd)}` : "Prête", inline: true },
        { name: "🎁 Récompenses à la victoire", value: `Tous les participants : ${L.RAID_PARTICIPATION_REWARD} Memocoins + part proportionnelle. Meilleur attaquant : +${L.RAID_TOP_BONUS} Memocoins.`, inline: false },
        { name: "📊 Top dégâts", value: topLines.slice(0, 1024), inline: false }
      );
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_raid_attack").setLabel("⚔️ Attaquer").setStyle(ButtonStyle.Danger).setDisabled(raid.defeated),
      navHub()
    );
    return { embed, components: [row] };
  }

  async function handleRaidAttack(interaction, userId) {
    rolloverWeekly();
    const raid = state.raid;
    if (raid.defeated) {
      await notify(interaction, "💀 Le boss de cette semaine est déjà vaincu. Un nouveau boss arrive lundi !");
      return show(interaction, buildRaidView(userId));
    }
    const now = Date.now();
    const cd = Math.max(0, (raidCooldowns.get(userId) || 0) - now);
    if (cd > 0) {
      await notify(interaction, `⏱️ Attaque en recharge : ${L.formatShortDuration(cd)}.`);
      return show(interaction, buildRaidView(userId));
    }
    const dj = ctx.getDonjon(userId) || {};
    const { damage, crit } = L.computeRaidDamage({ powerLevel: dj.powerLevel, skillLevel: dj.skillLevel, classType: dj.classType || "guerrier" });
    raid.damage[userId] = (Number(raid.damage[userId]) || 0) + damage;
    raid.hp = Math.max(0, raid.hp - damage);
    raidCooldowns.set(userId, now + L.RAID_ATTACK_COOLDOWN_MS);
    let notice = `⚔️ Tu infliges **${damage}** dégâts à ${raid.bossName}${crit ? " (coup critique !)" : ""}.`;
    if (raid.hp <= 0 && !raid.defeated) {
      raid.defeated = true;
      raid.defeatedAt = now;
      const rewards = L.computeRaidRewards(raid.damage, raid.maxHp);
      raid.rewards = Object.fromEntries(rewards.map((r) => [r.userId, r.reward]));
      for (const entry of rewards) {
        grantMemocoins(entry.userId, entry.reward);
        const f = getUserState(entry.userId);
        f.stats.total.raid_win = (f.stats.total.raid_win || 0) + 1;
        ctx.saveData();
        checkAchievements(entry.userId);
      }
      const lines = rewards.slice(0, 10).map((r) => `${r.top ? "🥇" : "•"} <@${r.userId}> — ${r.damage} dégâts, +${r.reward} Memocoins`).join("\n");
      announce(`⚔️ **Raid de boss** — ${L.pickZodiComment("raid")}\n${raid.bossName} est vaincu !\n${lines}`);
      notice += "\n💀 **Boss vaincu !** Les récompenses ont été distribuées aux participants.";
    }
    saveState();
    ctx.saveData();
    const unlocked = trackAction(userId, "raid");
    await show(interaction, buildRaidView(userId, notice));
    await notifyUnlocked(interaction, unlocked);
  }

  // ---------- Événement saisonnier ----------
  function buildEventView(userId, notice = "") {
    const f = getUserState(userId);
    const now = new Date();
    ensurePeriods(f, now);
    const today = L.parisDayKey(now);
    const event = L.getSeasonalEvent(now);
    const embed = new EmbedBuilder()
      .setTitle("🎉 Événement saisonnier")
      .setColor(event?.key === "christmas" ? 0xe74c3c : event?.key === "halloween" ? 0xe67e22 : 0x95a5a6);
    if (!event) {
      embed.setDescription((notice ? `${notice}\n\n` : "") + "Aucun événement saisonnier en cours pour le moment.\n\nLes événements reviennent chaque année :\n• 🎃 Halloween : du 25 au 31 octobre\n• 🎄 Noël : du 1er au 31 décembre")
        .addFields({ name: "📅 Prochain événement", value: L.describeNextSeasonalEvent(now), inline: false });
      const row = new ActionRowBuilder().addComponents(navHub());
      return { embed, components: [row] };
    }
    const claimedToday = f.event.dayKey === today;
    embed.setDescription((notice ? `${notice}\n\n` : "") + `${event.emoji} **${event.label}** — ${event.description}`)
      .addFields(
        { name: "🎁 Cadeau du jour", value: claimedToday ? "✅ Déjà ouvert aujourd'hui. Reviens demain !" : "Disponible ! Ouvre-le pour recevoir des ressources Minecraft et des Memocoins.", inline: false },
        { name: "🎲 Cadeaux possibles", value: event.gifts.map((g) => `• ${g.label}`).join("\n") + `\n• +${event.coins} Memocoins`, inline: false }
      );
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_event_claim").setLabel("🎁 Ouvrir le cadeau du jour").setStyle(ButtonStyle.Success).setDisabled(claimedToday),
      navHub()
    );
    return { embed, components: [row] };
  }

  async function handleEventClaim(interaction, userId) {
    const now = new Date();
    const event = L.getSeasonalEvent(now);
    if (!event) {
      await notify(interaction, "🎉 Aucun événement saisonnier en cours.");
      return show(interaction, buildEventView(userId));
    }
    const f = getUserState(userId);
    ensurePeriods(f, now);
    const today = L.parisDayKey(now);
    if (f.event.dayKey === today) {
      await notify(interaction, "🎁 Tu as déjà ouvert ton cadeau du jour. Reviens demain !");
      return show(interaction, buildEventView(userId));
    }
    const gift = L.getSeasonalGift(event, `${today}:${userId}`);
    if (!gift) {
      await notify(interaction, "🎁 Aucun cadeau disponible.");
      return show(interaction, buildEventView(userId));
    }
    const mc = ctx.getMinecraft(userId);
    mc[gift.field] = (Number(mc[gift.field]) || 0) + gift.amount;
    f.event.dayKey = today;
    grantMemocoins(userId, gift.coins);
    ctx.saveData();
    const unlocked = trackAction(userId, "event");
    const notice = `🎁 Cadeau ouvert : **${gift.label}** + **${gift.coins} Memocoins** ! ${event.emoji}`;
    await show(interaction, buildEventView(userId, notice));
    await notifyUnlocked(interaction, unlocked);
  }

  // ---------- Résumé du jour ----------
  function buildSummaryView(userId) {
    const now = new Date();
    const today = L.parisDayKey(now);
    let activePlayers = 0;
    let actionsToday = 0;
    let earnedToday = 0;
    let totalActions = 0;
    let achievements = 0;
    let topPlayer = null;
    for (const uid of ctx.getUserIds()) {
      try {
        const user = ctx.getBalance(uid);
        const f = user?.features;
        if (!f) continue;
        if (f.ach) achievements += Object.keys(f.ach).length;
        if (f.stats?.total) totalActions += Object.values(f.stats.total).reduce((sum, n) => sum + (Number(n) || 0), 0);
        if (f.day && f.day.key === today && (f.day.actions || 0) > 0) {
          activePlayers += 1;
          actionsToday += f.day.actions || 0;
          earnedToday += f.day.earned || 0;
          if (!topPlayer || (f.day.actions || 0) > topPlayer.actions) topPlayer = { userId: uid, actions: f.day.actions || 0 };
        }
      } catch (e) {}
    }
    const zodiLine = activePlayers === 0
      ? "Zodi : calme plat aujourd'hui... réveille les joueurs !"
      : L.pickZodiComment("daily");
    const embed = new EmbedBuilder()
      .setTitle("📰 Résumé du jour")
      .setColor(0x1abc9c)
      .setDescription(`🤖 ${zodiLine}`)
      .addFields(
        { name: "👥 Joueurs actifs", value: String(activePlayers), inline: true },
        { name: "🎮 Actions aujourd'hui", value: String(actionsToday), inline: true },
        { name: "🪙 Memocoins gagnés (nouveautés)", value: String(earnedToday), inline: true },
        { name: "🏅 Top joueur du jour", value: topPlayer ? `<@${topPlayer.userId}> — ${topPlayer.actions} action(s)` : "Aucun", inline: true },
        { name: "♾️ Actions suivies (total)", value: String(totalActions), inline: true },
        { name: "🏅 Succès débloqués (total)", value: String(achievements), inline: true },
        { name: "⏳ Remise à zéro", value: `Dans ${L.formatShortDuration(L.getMsUntilNextParisMidnight(now))}`, inline: true }
      );
    const row = new ActionRowBuilder().addComponents(
      navHub()
    );
    return { embed, components: [row] };
  }

  // ---------- Aide ----------
  const HELP_PAGES = {
    games: {
      title: "❓ Aide — Jeux",
      description: [
        "**🪙 Memocoin** : banque, don, vol. **🛒 Magasin** : boutiques par univers (jeux d'argent, Memocoin, Minecraft, Pokémon, Donjon, Zombie) avec recherche d'article.",
        "**⛏️ Minecraft** : récolte du bois, craft, four, grotte, ferme, Nether, portail, structures.",
        "**🌎 Pokémon** : lance des combats, attaque, défend, utilise des potions et des Pokéballs pour capturer et gagner des Pokédollars.",
        "**🧨 Donjon** : 9 monstres + 1 boss, classes, compétences, pouvoirs, reliques et série de victoires.",
        "**🧟 Apocalypse Zombie** : explore, fouille, combats et améliore ta base.",
        "**🎲 Hasard** : dés configurables et pile ou face. **💸 Jeux d'argent** : roulette, Casino, Slotomania.",
        "**🔮 Horoscope** : prédiction et oracle du jour.",
        "**Nouveaux jeux** : ⭕ Morpion et 🔴 Puissance 4 (contre Zodi ou en duel à deux joueurs), 🃏 Blackjack (contre Zodi ou jusqu'à 5 joueurs, mises de 10 à 100 Memocoins, doubler, séparer, assurance, abandon, plusieurs manches), 🪢 Pendu, 🧠 Devinette Zodi, ⚔️ Raid de boss."
      ].join("\n\n")
    },
    activity: {
      title: "❓ Aide — Activités",
      description: [
        "**📅 Récompense du jour** : une récompense par jour, de 300 à 900 Memocoins selon ta série.",
        "**📜 Quêtes journalières** : 3 quêtes par jour (une quotidienne, une jeu, une nouveauté). Termine-les puis réclame les récompenses.",
        "**🏅 Succès** : 25 succès à débloquer, chacun rapporte des Memocoins automatiquement.",
        "**🏆 Classements** : Memocoins, Minecraft, Donjon, Pokémon et mois en cours.",
        "**🎟️ Loterie** : achète des tickets à 250 Memocoins, tirage chaque dimanche à 20h.",
        "**🏆 Tournoi** : 10 points par action suivie, podium dimanche à 20h30. Tournoi de dresseurs Pokémon : 1 point par combat Pokémon.",
        "**⚔️ Raid de boss** : attaque le boss de la semaine avec les autres joueurs. Nouveau boss chaque lundi.",
        "**🎉 Événement** : cadeau quotidien pendant Halloween et Noël.",
        "**📰 Résumé du jour** : activité du jour et commentaire de Zodi.",
        "**💬 Zodi** : le bouton « Écrire à Zodi » permet de discuter avec l'IA."
      ].join("\n")
    },
    shop: {
      title: "❓ Aide — Boutiques",
      description: [
        "Le magasin regroupe 6 boutiques : Jeux d'argent, Memocoin, Minecraft, Pokémon, Donjon et Zombie.",
        "Chaque boutique affiche les articles, les prix et ton solde. Les boutons d'achat s'activent quand tu as assez de monnaie.",
        "Utilise **🔎 Rechercher** dans le menu Magasin pour trouver un article par son nom (exemple : « diamant », « reset », « potion ») : le bot t'indique la boutique et le prix.",
        "Le **🧳 Marchand ambulant** est ouvert de 14h à 16h (heure de Paris)."
      ].join("\n\n")
    },
    admin: {
      title: "❓ Aide — Admin",
      description: [
        "Accès réservé à l'administrateur unique du bot.",
        "**📊 Tableau de bord** : joueurs, activité du jour, Memocoins en circulation, caisse de la loterie, raid, sauvegarde de `data.json`.",
        "**🎛️ Jeux on/off** : active ou coupe un jeu sans redémarrer le bot (le changement est immédiat).",
        "**💾 Sauvegarde automatique** : `data.json` est copié dans le dossier `backups/` toutes les 6 heures. Les 12 dernières copies sont gardées.",
        "Les autres boutons (Pouvoirs du bot, Prison, Dette, Cybersécurité, Arrêt/Redémarrage, Maintenance) restent inchangés."
      ].join("\n\n")
    }
  };

  function buildHelpView() {
    const embed = new EmbedBuilder()
      .setTitle("❓ Aide")
      .setColor(0x3498db)
      .setDescription("Choisis une rubrique pour voir comment utiliser le bot.\n\n🤖 **Zodi** : le bot discute aussi avec toi (IA via OpenRouter, sinon modèle local).")
      .addFields(
        { name: "🎮 Jeux", value: "Memocoin, magasin, Minecraft, Pokémon, Donjon, Zombie, hasard, jeux d'argent, horoscope et nouveaux jeux.", inline: false },
        { name: "🌟 Activités", value: "Récompense du jour, quêtes, succès, classements, loterie, tournois, raid, événements.", inline: false }
      );
    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_help_games").setLabel("🎮 Jeux").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("feat_help_activity").setLabel("🌟 Activités").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("feat_help_shop").setLabel("🛒 Boutiques").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("feat_help_admin").setLabel("🔒 Admin").setStyle(ButtonStyle.Secondary)
    );
    const row2 = new ActionRowBuilder().addComponents(navMain());
    return { embed, components: [row1, row2] };
  }

  function buildHelpPageView(page) {
    const data = HELP_PAGES[page] || HELP_PAGES.games;
    const embed = new EmbedBuilder()
      .setTitle(data.title)
      .setColor(0x3498db)
      .setDescription(data.description);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_open_help").setLabel("🔙 Aide").setStyle(ButtonStyle.Secondary),
      navMain()
    );
    return { embed, components: [row] };
  }

  // ---------- Admin : tableau de bord & jeux on/off ----------
  function buildAdminDashboardView() {
    rolloverWeekly();
    const now = new Date();
    const today = L.parisDayKey(now);
    const ids = ctx.getUserIds();
    let activeToday = 0;
    let actionsToday = 0;
    let totalActions = 0;
    let totalCoins = 0;
    let achievements = 0;
    for (const uid of ids) {
      try {
        const user = ctx.getBalance(uid);
        totalCoins += (user.inventory || 0) + (user.bank || 0);
        const f = user?.features;
        if (!f) continue;
        if (f.ach) achievements += Object.keys(f.ach).length;
        if (f.stats?.total) totalActions += Object.values(f.stats.total).reduce((sum, n) => sum + (Number(n) || 0), 0);
        if (f.day && f.day.key === today && (f.day.actions || 0) > 0) {
          activeToday += 1;
          actionsToday += f.day.actions || 0;
        }
      } catch (e) {}
    }
    let dataSizeKb = "?";
    try { dataSizeKb = (fs.statSync(dataFilePath).size / 1024).toFixed(1); } catch (e) {}
    const lastBackup = state.backups.lastAt ? `<t:${Math.floor(state.backups.lastAt / 1000)}:R> (${state.backups.lastName || "?"})` : "Aucune sauvegarde pour l'instant";
    const disabledList = GAME_TOGGLES.filter((g) => state.toggles[g.key]).map((g) => g.label);
    const embed = new EmbedBuilder()
      .setTitle("📊 Tableau de bord")
      .setColor(0x1abc9c)
      .addFields(
        { name: "👥 Joueurs enregistrés", value: String(ids.length), inline: true },
        { name: "🟢 Actifs aujourd'hui", value: String(activeToday), inline: true },
        { name: "🎮 Actions aujourd'hui", value: String(actionsToday), inline: true },
        { name: "💾 Taille de data.json", value: `${dataSizeKb} Ko`, inline: true },
        { name: "♾️ Actions suivies (total)", value: String(totalActions), inline: true },
        { name: "🏅 Succès débloqués", value: String(achievements), inline: true },
        { name: "💰 Memocoins en circulation", value: String(totalCoins), inline: true },
        { name: "🎟️ Cagnotte loterie", value: `${state.lottery.pot || 0} Memocoins (${L.totalTickets(state.lottery.tickets)} ticket(s))`, inline: true },
        { name: "⚔️ Raid", value: state.raid.defeated ? "Boss vaincu" : `${state.raid.bossName} — ${state.raid.hp}/${state.raid.maxHp} PV`, inline: true },
        { name: "🎮 Jeux désactivés", value: disabledList.length ? disabledList.join(", ") : "Aucun", inline: false },
        { name: "💾 Dernière sauvegarde auto", value: lastBackup, inline: false }
      );
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_admin_toggles").setLabel("🎛️ Jeux on/off").setStyle(ButtonStyle.Primary),
      navAdmin()
    );
    return { embed, components: [row] };
  }

  function buildTogglesView(notice = "") {
    const embed = new EmbedBuilder()
      .setTitle("🎛️ Jeux on/off")
      .setColor(0x9b59b6)
      .setDescription((notice ? `${notice}\n\n` : "") + "Clique sur un jeu pour l'activer (✅) ou le couper (⛔) immédiatement, sans redémarrer le bot. Les boutons désactivés ne répondent plus aux joueurs (l'admin garde l'accès).");
    const rows = [];
    for (let i = 0; i < GAME_TOGGLES.length; i += 5) {
      const chunk = GAME_TOGGLES.slice(i, i + 5);
      rows.push(new ActionRowBuilder().addComponents(...chunk.map((g) => {
        const disabled = Boolean(state.toggles[g.key]);
        return new ButtonBuilder()
          .setCustomId(`feat_toggle_${g.key}`)
          .setLabel(`${disabled ? "⛔" : "✅"} ${g.label}`)
          .setStyle(disabled ? ButtonStyle.Danger : ButtonStyle.Success);
      })));
    }
    rows.push(new ActionRowBuilder().addComponents(navAdmin()));
    return { embed, components: rows };
  }

  // ==========================
  // MAGASIN : recherche
  // ==========================
  function buildShopSearchView(query) {
    const q = String(query || "").trim();
    const results = L.searchShopCatalog(q);
    const embed = new EmbedBuilder()
      .setTitle("🔎 Recherche boutique")
      .setColor(0x16a085);
    if (!results.length) {
      embed.setDescription(`Aucun article trouvé pour « ${q} ».\n\nEssaie par exemple : diamant, reset, potion, bouclier, protection, balle…`);
    } else {
      const lines = results.slice(0, 15).map((r) => `• **${r.name}** — ${r.price} *(boutique ${r.catLabel})*`);
      embed.setDescription(`Résultats pour « ${q} » :\n\n${lines.join("\n").slice(0, 3500)}`);
    }
    const cats = [...new Set(results.map((r) => r.cat))].slice(0, 4);
    const buttons = cats.map((cat) => new ButtonBuilder()
      .setCustomId(`shop_cat_${cat}`)
      .setLabel(`🛒 ${L.SHOP_CATEGORY_LABELS[cat] || cat}`)
      .setStyle(ButtonStyle.Primary));
    buttons.push(new ButtonBuilder().setCustomId("feat_open_shop").setLabel("🛒 Boutiques").setStyle(ButtonStyle.Secondary));
    const row = new ActionRowBuilder().addComponents(...buttons.slice(0, 5));
    return { embed, components: [row] };
  }

  // ==========================
  // JEUX DE PLATEAU : Morpion, Puissance 4, Pendu, Devinettes
  // ==========================
  const sessions = new Map(); // messageId -> session morpion / puissance 4
  const hangmanGames = new Map(); // messageId -> partie de pendu
  const boardCooldown = new Map(); // userId -> timestamp (anti-spam)

  function boardMenuView(gameKey) {
    const isTtt = gameKey === "ttt";
    const embed = new EmbedBuilder()
      .setTitle(isTtt ? "⭕ Morpion" : "🔴 Puissance 4")
      .setColor(isTtt ? 0x3498db : 0xe74c3c)
      .setDescription(isTtt
        ? "Aligne 3 symboles avant Zodi ou ton adversaire.\n\n**🤖 Contre Zodi** : victoire +150 Memocoins, égalité +50.\n**👥 Duel** : un deuxième joueur rejoint la partie, le gagnant reçoit +300 Memocoins (égalité +100 chacun).\n\nLes boutons du plateau s'utilisent à tour de rôle."
        : "Aligne 4 jetons dans une colonne, une ligne ou une diagonale.\n\n**🤖 Contre Zodi** : victoire +250 Memocoins, égalité +50.\n**👥 Duel** : un deuxième joueur rejoint la partie, le gagnant reçoit +300 Memocoins (égalité +100 chacun).\n\nClique sur un numéro pour lâcher un jeton dans la colonne.");
    const prefix = isTtt ? "feat_ttt" : "feat_p4";
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${prefix}_bot`).setLabel("🤖 Contre Zodi").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`${prefix}_duel`).setLabel("👥 Duel à 2 joueurs").setStyle(ButtonStyle.Primary),
      navGames()
    );
    return { embed, components: [row] };
  }

  function createSession(gameKey, mode, userId, messageId) {
    return {
      game: gameKey,
      mode,
      hostId: userId,
      guestId: null,
      messageId,
      board: gameKey === "ttt" ? L.tttNewBoard() : L.p4NewBoard(),
      turn: "X",
      status: mode === "duel" ? "lobby" : "playing",
      winner: null,
      createdAt: Date.now()
    };
  }

  function boardSymbols(session) {
    const xId = session.hostId;
    const oId = session.mode === "bot" ? "bot" : session.guestId;
    return { X: xId, O: oId };
  }

  function boardPlayerIds(session) {
    return session.mode === "bot" ? [session.hostId] : [session.hostId, session.guestId].filter(Boolean);
  }

  function buildTttView(session, notice = "") {
    const symbols = boardSymbols(session);
    const statusText = session.status === "lobby"
      ? "⏳ En attente d'un adversaire... Clique sur **Rejoindre** pour jouer contre <@" + session.hostId + ">."
      : session.status === "finished"
        ? (session.winner === "draw" ? "🤝 Égalité !" : `🏆 <@${symbols[session.winner]}> gagne la partie !`)
        : (session.turn === "X" ? `❌ Au tour de <@${session.hostId}>` : (session.mode === "bot" ? "⭕ Zodi réfléchit..." : `⭕ Au tour de <@${session.guestId}>`));
    const cellEmoji = { X: "❌", O: "⭕" };
    const lines = [0, 1, 2].map((r) => [0, 1, 2].map((c) => cellEmoji[session.board[r * 3 + c]] || "⬜").join(" ")).join("\n");
    const embed = new EmbedBuilder()
      .setTitle("⭕ Morpion")
      .setColor(session.status === "finished" ? 0xf39c12 : 0x3498db)
      .setDescription((notice ? `${notice}\n\n` : "") + `${statusText}\n\n${lines}`)
      .addFields(
        { name: "❌ Joueur", value: `<@${session.hostId}>`, inline: true },
        { name: "⭕ Adversaire", value: session.mode === "bot" ? "🤖 Zodi" : (session.guestId ? `<@${session.guestId}>` : "En attente"), inline: true }
      );
    const rows = [];
    if (session.status === "lobby") {
      rows.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("feat_ttt_join").setLabel("🙋 Rejoindre la partie").setStyle(ButtonStyle.Success),
        navGames()
      ));
      return { embed, components: rows };
    }
    for (let r = 0; r < 3; r++) {
      rows.push(new ActionRowBuilder().addComponents(
        ...[0, 1, 2].map((c) => {
          const idx = r * 3 + c;
          const value = session.board[idx];
          const finished = session.status === "finished";
          const style = value === "X" ? ButtonStyle.Primary : value === "O" ? ButtonStyle.Danger : ButtonStyle.Secondary;
          return new ButtonBuilder()
            .setCustomId(`feat_ttt_cell_${idx}`)
            .setLabel(cellEmoji[value] || "⬜")
            .setStyle(style)
            .setDisabled(finished || Boolean(value));
        })
      ));
    }
    rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_ttt_again").setLabel("🔄 Rejouer").setStyle(ButtonStyle.Success),
      navGames()
    ));
    return { embed, components: rows };
  }

  function buildP4View(session, notice = "") {
    const symbols = boardSymbols(session);
    const statusText = session.status === "lobby"
      ? "⏳ En attente d'un adversaire... Clique sur **Rejoindre** pour jouer contre <@" + session.hostId + ">."
      : session.status === "finished"
        ? (session.winner === "draw" ? "🤝 Égalité ! La grille est pleine." : `🏆 <@${symbols[session.winner]}> gagne la partie !`)
        : (session.turn === "X" ? `❌ Au tour de <@${session.hostId}>` : (session.mode === "bot" ? "🔵 Zodi réfléchit..." : `🔵 Au tour de <@${session.guestId}>`));
    const cellEmoji = { X: "❌", O: "🔵" };
    const lines = session.board.map((row) => row.map((cell) => cellEmoji[cell] || "⬛").join("")).join("\n");
    const numbers = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣"];
    const embed = new EmbedBuilder()
      .setTitle("🔴 Puissance 4")
      .setColor(session.status === "finished" ? 0xf39c12 : 0xe74c3c)
      .setDescription((notice ? `${notice}\n\n` : "") + `${statusText}\n\n${lines}\n${numbers.join("")}`)
      .addFields(
        { name: "❌ Joueur", value: `<@${session.hostId}>`, inline: true },
        { name: "🔵 Adversaire", value: session.mode === "bot" ? "🤖 Zodi" : (session.guestId ? `<@${session.guestId}>` : "En attente"), inline: true }
      );
    const rows = [];
    if (session.status === "lobby") {
      rows.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("feat_p4_join").setLabel("🙋 Rejoindre la partie").setStyle(ButtonStyle.Success),
        navGames()
      ));
      return { embed, components: rows };
    }
    const finished = session.status === "finished";
    const colButton = (c) => new ButtonBuilder()
      .setCustomId(`feat_p4_col_${c}`)
      .setLabel(numbers[c])
      .setStyle(ButtonStyle.Primary)
      .setDisabled(finished || Boolean(session.board[0][c]));
    rows.push(new ActionRowBuilder().addComponents(colButton(0), colButton(1), colButton(2), colButton(3), colButton(4)));
    rows.push(new ActionRowBuilder().addComponents(
      colButton(5),
      colButton(6),
      new ButtonBuilder().setCustomId("feat_p4_again").setLabel("🔄 Rejouer").setStyle(ButtonStyle.Success),
      navGames()
    ));
    return { embed, components: rows };
  }

  function buildBoardView(session, notice = "") {
    return session.game === "ttt" ? buildTttView(session, notice) : buildP4View(session, notice);
  }

  // Renvoie true si la partie vient de se terminer (et distribue les récompenses).
  function finalizeBoardIfDone(session) {
    const gameKey = session.game;
    let winner = gameKey === "ttt" ? L.tttWinner(session.board) : L.p4Winner(session.board);
    if (!winner) return false;
    session.status = "finished";
    session.winner = winner;
    const symbols = boardSymbols(session);
    const isDraw = winner === "draw";
    const winnerId = isDraw ? null : symbols[winner];
    const players = boardPlayerIds(session);
    const rewards = {};
    if (gameKey === "ttt") {
      if (session.mode === "bot") {
        if (winnerId === session.hostId) rewards[session.hostId] = 150;
        else if (isDraw) rewards[session.hostId] = 50;
      } else if (isDraw) {
        rewards[session.hostId] = 100;
        if (session.guestId) rewards[session.guestId] = 100;
      } else if (winnerId) {
        rewards[winnerId] = 300;
      }
    } else {
      if (session.mode === "bot") {
        if (winnerId === session.hostId) rewards[session.hostId] = 250;
        else if (isDraw) rewards[session.hostId] = 50;
      } else if (isDraw) {
        rewards[session.hostId] = 100;
        if (session.guestId) rewards[session.guestId] = 100;
      } else if (winnerId) {
        rewards[winnerId] = 300;
      }
    }
    for (const uid of players) {
      const reward = rewards[uid] || 0;
      if (reward > 0) grantMemocoins(uid, reward);
      const keys = ["game", gameKey];
      if (uid === winnerId) keys.push("board_win");
      trackAction(uid, keys);
    }
    ctx.saveData();
    return true;
  }

  function describeBoardResult(session) {
    const gameKey = session.game;
    const symbols = boardSymbols(session);
    if (session.status !== "finished") return "";
    if (session.winner === "draw") {
      return `🤝 Égalité ! ${session.mode === "bot" ? "+50 Memocoins pour ta participation." : "+100 Memocoins pour chacun."}`;
    }
    const winnerId = symbols[session.winner];
    const label = gameKey === "ttt" ? "Morpion" : "Puissance 4";
    const rewardLabel = session.mode === "bot" ? (gameKey === "ttt" ? 150 : 250) : 300;
    if (session.mode === "bot") {
      const hostWon = winnerId === session.hostId;
      const zodi = L.pickZodiComment(hostWon ? "win" : "lose");
      return hostWon
        ? `🎉 Tu gagnes la partie de ${label} ! +${rewardLabel} Memocoins.\n🤖 ${zodi}`
        : `😅 Zodi gagne cette partie de ${label}. Retente ta chance !\n🤖 ${zodi}`;
    }
    return `🏆 <@${winnerId}> gagne la partie de ${label} ! +${rewardLabel} Memocoins.\n🤖 ${L.pickZodiComment("win")}`;
  }

  async function handleBoardStart(interaction, userId, gameKey, mode) {
    const messageId = interaction.message?.id || null;
    if (!messageId) {
      await notify(interaction, "❌ Impossible de lancer la partie sur ce message.");
      return null;
    }
    const session = createSession(gameKey, mode, userId, messageId);
    sessions.set(messageId, session);
    trackAction(userId, ["game", gameKey]);
    return show(interaction, buildBoardView(session));
  }

  async function handleBoardJoin(interaction, userId, gameKey) {
    const messageId = interaction.message?.id || null;
    const session = messageId ? sessions.get(messageId) : null;
    if (!session || session.game !== gameKey) {
      await notify(interaction, "⌛ Cette partie est expirée. Relance-la depuis le menu Jeux.");
      return null;
    }
    if (session.mode !== "duel" || session.status !== "lobby") {
      await notify(interaction, "⏳ Cette partie a déjà commencé.");
      return show(interaction, buildBoardView(session));
    }
    if (userId === session.hostId) {
      await notify(interaction, "Tu es déjà dans la partie. Attends qu'un autre joueur clique sur Rejoindre !");
      return null;
    }
    session.guestId = userId;
    session.status = "playing";
    session.turn = "X";
    return show(interaction, buildBoardView(session, `🙋 <@${userId}> rejoint la partie ! <@${session.hostId}> commence.`));
  }

  async function handleBoardMove(interaction, userId, gameKey, param) {
    const messageId = interaction.message?.id || null;
    const session = messageId ? sessions.get(messageId) : null;
    if (!session || session.game !== gameKey) {
      await notify(interaction, "⌛ Cette partie est expirée. Relance-la depuis le menu Jeux.");
      return null;
    }
    if (session.status === "lobby") {
      await notify(interaction, "⏳ La partie n'a pas encore commencé : il faut un adversaire.");
      return null;
    }
    if (session.status !== "playing") {
      await notify(interaction, "Cette partie est terminée. Clique sur Rejouer !");
      return show(interaction, buildBoardView(session));
    }
    if (!boardPlayerIds(session).includes(userId)) {
      await notify(interaction, "❌ Cette partie ne te concerne pas.");
      return null;
    }
    if (session.mode === "duel") {
      const currentId = session.turn === "X" ? session.hostId : session.guestId;
      if (userId !== currentId) {
        await notify(interaction, "⏳ C'est au tour de ton adversaire.");
        return null;
      }
    }
    if (gameKey === "ttt") {
      const idx = Number(param);
      if (!Number.isInteger(idx) || idx < 0 || idx > 8) return null;
      if (session.board[idx]) {
        await notify(interaction, "Cette case est déjà prise.");
        return null;
      }
      session.board[idx] = session.turn;
      if (!finalizeBoardIfDone(session)) {
        session.turn = session.turn === "X" ? "O" : "X";
        if (session.mode === "bot" && session.turn === "O" && session.status === "playing") {
          const botIdx = L.tttBotMove(session.board, "O", "X");
          if (botIdx >= 0) session.board[botIdx] = "O";
          if (!finalizeBoardIfDone(session)) session.turn = "X";
        }
      }
    } else {
      const col = Number(param);
      if (!Number.isInteger(col) || col < 0 || col > L.P4_COLS - 1) return null;
      if (L.p4Drop(session.board, col, session.turn) < 0) {
        await notify(interaction, "Cette colonne est déjà pleine.");
        return null;
      }
      if (!finalizeBoardIfDone(session)) {
        session.turn = session.turn === "X" ? "O" : "X";
        if (session.mode === "bot" && session.turn === "O" && session.status === "playing") {
          const botCol = L.p4BotMove(session.board, "O", "X");
          if (botCol >= 0) L.p4Drop(session.board, botCol, "O");
          if (!finalizeBoardIfDone(session)) session.turn = "X";
        }
      }
    }
    const notice = session.status === "finished" ? describeBoardResult(session) : "";
    return show(interaction, buildBoardView(session, notice));
  }

  async function handleBoardAgain(interaction, userId, gameKey) {
    const messageId = interaction.message?.id || null;
    const session = messageId ? sessions.get(messageId) : null;
    if (session && session.mode === "duel" && session.hostId !== userId) {
      await notify(interaction, "❌ Seul le créateur de la partie peut relancer un duel.");
      return null;
    }
    const mode = session?.mode || "bot";
    return handleBoardStart(interaction, userId, gameKey, mode);
  }

  // ---------- Blackjack ----------
  const blackjackSessions = new Map(); // messageId -> session blackjack
  const BJ_PLAYER_COLORS = ["🔴", "🔵", "🟢", "🟡", "🟣"];

  function bjColor(index) {
    return BJ_PLAYER_COLORS[Math.max(0, index) % BJ_PLAYER_COLORS.length];
  }

  // Boutons de mise rapide (dans les limites du blackjack).
  const BJ_QUICK_BETS = [L.BJ_MIN_BET, 25, 50, L.BJ_MAX_BET]
    .filter((amount, index, arr) => amount >= L.BJ_MIN_BET && amount <= L.BJ_MAX_BET && arr.indexOf(amount) === index)
    .sort((a, b) => a - b);

  function formatSigned(amount) {
    const value = Math.floor(Number(amount) || 0);
    return `${value >= 0 ? "+" : ""}${value}`;
  }

  function buildBlackjackMenuView() {
    const embed = new EmbedBuilder()
      .setTitle("🃏 Blackjack")
      .setColor(0x27ae60)
      .setDescription(
        "Approche-toi de 21 sans dépasser et bats le croupier Zodi. Chaque manche se joue avec une mise en Memocoins (ton argent du bot).\n\n" +
        `**💰 Mise initiale** : de ${L.BJ_MIN_BET} à ${L.BJ_MAX_BET} Memocoins.\n` +
        "**💵 Paiements** : victoire 1 contre 1. Blackjack naturel (21 avec 2 cartes) : 3 contre 2 (1,5 fois la mise). Égalité : mise remboursée. Défaite : mise perdue.\n" +
        "**🎯 Options de mise** :\n" +
        "• ⏬ **Doubler** : sur tes 2 premières cartes, ajoute une mise égale et reçois une seule carte.\n" +
        "• ✂️ **Séparer** : sur 2 cartes de même valeur, forme 2 mains avec une mise égale sur chacune (une seule séparation).\n" +
        "• 🛡️ **Assurance** : si le croupier montre un As, mise la moitié de ta mise. Elle est payée 2 contre 1 s'il a un blackjack.\n" +
        "• 🏳️ **Abandonner** : sur tes 2 premières cartes, tu récupères la moitié de ta mise.\n\n" +
        "**🔁 Plusieurs manches** : après chaque manche, place une nouvelle mise et rejoue. Les gains s'additionnent.\n" +
        "**🤖 Contre Zodi** : solo contre le croupier.\n" +
        "**👥 Multijoueur** : jusqu'à 5 joueurs, chacun sa couleur (🔴 🔵 🟢 🟡 🟣).\n\n" +
        "Le croupier reste sur 17."
      );
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("feat_bj_solo").setLabel("🤖 Contre Zodi").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId("feat_bj_multi").setLabel("👥 Multijoueur").setStyle(ButtonStyle.Primary),
      navGames()
    );
    return { embed, components: [row] };
  }

  function createBjHand(bet, cards, natural = false, fromSplit = false) {
    return { bet, cards, natural, fromSplit, status: natural ? "natural" : "playing", result: null, payout: 0, net: 0 };
  }

  function createBjPlayer(userId) {
    return {
      userId,
      hands: [],
      handIndex: 0,
      status: "waiting",
      result: null,
      bet: 0,
      lastBet: 0,
      insurance: 0,
      insurancePayout: 0,
      staked: 0,
      returned: 0,
      net: 0,
      totalGain: 0,
      rounds: 0
    };
  }

  function createBjSession(mode, hostId, messageId) {
    return {
      game: "bj",
      mode,
      hostId,
      messageId,
      round: 0,
      players: [createBjPlayer(hostId)],
      dealerHand: [],
      deck: [],
      turnIndex: 0,
      currentPlayerId: null,
      insurancePending: [],
      lastSummary: "",
      status: mode === "solo" ? "betting" : "lobby",
      createdAt: Date.now()
    };
  }

  function bjAllBet(session) {
    return session.players.length > 0 && session.players.every((p) => p.bet > 0);
  }

  // Fin de manche : on repasse directement aux mises de la manche suivante, sans bouton Continuer.
  function openBjBetting(session) {
    for (const player of session.players) {
      if (player.bet > 0) player.lastBet = player.bet;
      player.bet = 0;
      player.status = "waiting";
    }
    session.turnIndex = 0;
    session.currentPlayerId = null;
    session.insurancePending = [];
    session.status = "betting";
  }

  function bjResultLabel(result) {
    if (result === "natural") return "🎉 Blackjack naturel";
    if (result === "win") return "✅ Gagné";
    if (result === "push") return "🤝 Égalité";
    if (result === "bust") return "💥 Dépasse 21";
    if (result === "surrender") return "🏳️ Abandon";
    return "❌ Perdu";
  }

  function bjHandStatusLabel(hand) {
    if (hand.status === "playing") return "À jouer";
    if (hand.status === "stand") return "✋ Reste";
    if (hand.status === "bust") return "💥 Dépasse 21";
    if (hand.status === "natural") return "🎉 Blackjack naturel";
    if (hand.status === "surrender") return "🏳️ Abandon";
    if (hand.status === "done") return bjResultLabel(hand.result);
    return "Prêt";
  }

  function bjFinishedNotice(session) {
    const dealerTotal = L.bjHandTotal(session.dealerHand);
    const lines = [];
    for (const player of session.players) {
      const who = session.mode === "solo" ? "Toi" : `<@${player.userId}>`;
      player.hands.forEach((hand, index) => {
        const tag = player.hands.length > 1 ? ` (main ${index + 1})` : "";
        if (hand.result === "natural") lines.push(`🎉 ${who}${tag} : blackjack naturel ! ${formatSigned(hand.net)} Memocoins (mise ${hand.bet}).`);
        else if (hand.result === "win") lines.push(`🎉 ${who}${tag} : gagne ${formatSigned(hand.net)} Memocoins (mise ${hand.bet}).`);
        else if (hand.result === "push") lines.push(`🤝 ${who}${tag} : égalité, mise remboursée (${hand.bet} Memocoins).`);
        else if (hand.result === "bust") lines.push(`💥 ${who}${tag} : dépasse 21, mise perdue (-${hand.bet}).`);
        else if (hand.result === "surrender") lines.push(`🏳️ ${who}${tag} : abandon, ${hand.payout} Memocoin(s) rendu(s) sur ${hand.bet}.`);
        else lines.push(`😅 ${who}${tag} : perd ${L.bjHandTotal(hand.cards)} contre ${dealerTotal}, mise perdue (-${hand.bet}).`);
      });
      if (player.insurance > 0) {
        lines.push(player.insurancePayout > 0
          ? `🛡️ ${who} : assurance gagnée, +${player.insurancePayout} Memocoins (mise ${player.insurance}, payée 2 contre 1).`
          : `🛡️ ${who} : assurance perdue (-${player.insurance}).`);
      }
      lines.push(`${who} : total de la manche ${formatSigned(player.net)} Memocoin(s).`);
    }
    return `🏁 Manche ${session.round} terminée — croupier : ${dealerTotal}.\n${lines.join("\n")}`;
  }

  function buildBjView(session, notice = "") {
    const inLobby = session.status === "lobby";
    const betting = session.status === "betting";
    const insurance = session.status === "insurance";
    const playing = session.status === "playing";
    const finished = session.status === "finished";
    const dealerHidden = insurance || playing;
    const shownRound = inLobby || betting ? session.round + 1 : session.round;
    const currentIndex = session.players.findIndex((p) => p.userId === session.currentPlayerId);
    const currentPlayer = currentIndex >= 0 ? session.players[currentIndex] : null;

    // Bandeau d'état : une phrase simple qui dit ce qui se passe et quoi faire.
    let statusText;
    if (inLobby) {
      statusText = "⏳ **Table en attente** : clique sur **🙋 Rejoindre** pour t'asseoir. Le créateur lance la partie avec **▶️ Lancer** (2 joueurs minimum).";
    } else if (betting) {
      const resultLine = session.round > 0
        ? `🏁 **Manche ${session.round} terminée** — croupier : **${L.bjHandTotal(session.dealerHand)}**.\n\n`
        : "";
      statusText = resultLine + (session.mode === "multi"
        ? `💰 **Manche ${shownRound}** : choisissez une mise rapide ou **✏️ Autre mise** (de ${L.BJ_MIN_BET} à ${L.BJ_MAX_BET} Memocoins). Les cartes sont distribuées dès que tout le monde a misé.`
        : `💰 **Manche ${shownRound}** : choisis une mise rapide ou **✏️ Autre mise** (de ${L.BJ_MIN_BET} à ${L.BJ_MAX_BET} Memocoins). Les cartes sont distribuées dès que ta mise est validée.`);
    } else if (insurance) {
      statusText = "🛡️ Le croupier montre un **As**. Chaque joueur choisit : **🛡️ Assurance** (la moitié de ta mise, payée 2 contre 1 s'il a un blackjack) ou **▶️ Continuer sans assurance**.";
    } else if (playing) {
      const handNote = currentPlayer && currentPlayer.hands.length > 1 ? ` — main ${currentPlayer.handIndex + 1}/${currentPlayer.hands.length}` : "";
      statusText = `👉 **Au tour de ${bjColor(currentIndex)} <@${session.currentPlayerId}>**${handNote}. Utilise les boutons ci-dessous pour jouer ta main.`;
    } else {
      statusText = bjFinishedNotice(session);
    }

    // Carte du croupier : dos de cartes avant la distribution, 2e carte cachée pendant la manche.
    let dealerName = "🎩 Croupier Zodi";
    let dealerText;
    if (inLobby) {
      dealerText = `${L.BJ_CARD_BACK} ${L.BJ_CARD_BACK}\nLes cartes arrivent après les mises.`;
    } else if (betting) {
      if (session.round > 0 && session.dealerHand.length) {
        dealerName = `🎩 Croupier Zodi — manche ${session.round}`;
        dealerText = `${L.bjFormatHandEmoji(session.dealerHand)}\nTotal : **${L.bjHandTotal(session.dealerHand)}**`;
      } else {
        dealerText = `${L.BJ_CARD_BACK} ${L.BJ_CARD_BACK}\nEn attente des mises.`;
      }
    } else if (dealerHidden) {
      const visible = L.bjHandTotal(session.dealerHand.slice(0, 1));
      dealerText = `${L.bjFormatHandEmoji(session.dealerHand, true)}\nTotal visible : **${visible}** + ❓`;
    } else {
      dealerText = `${L.bjFormatHandEmoji(session.dealerHand)}\nTotal : **${L.bjHandTotal(session.dealerHand)}**`;
    }

    // Une place par joueur, côte à côte comme un plateau : cartes, total, mise et résultat.
    const seatFields = session.players.map((player, index) => {
      const isTurn = playing && player.userId === session.currentPlayerId;
      const who = session.mode === "solo" ? "Toi" : `<@${player.userId}>`;
      const name = `${bjColor(index)} ${who}${isTurn ? " 👈" : ""}`;
      const lines = [];
      if (inLobby) {
        lines.push(index === 0 ? "👑 Créateur de la table" : "✅ Prêt à jouer");
      } else if (betting) {
        if (session.round > 0 && player.hands.length) {
          player.hands.forEach((hand, hi) => {
            const tag = player.hands.length > 1 ? `Main ${hi + 1} : ` : "";
            lines.push(`${tag}${L.bjFormatHandEmoji(hand.cards)} · **${L.bjHandTotal(hand.cards)}** · ${bjResultLabel(hand.result)} ${formatSigned(hand.net)}`);
          });
          if (player.insurance > 0) {
            lines.push(player.insurancePayout > 0
              ? `🛡️ Assurance gagnée : ${formatSigned(player.insurancePayout - player.insurance)}`
              : `🛡️ Assurance perdue : -${player.insurance}`);
          }
        }
        if (player.bet > 0) lines.push(`💰 Mise : **${player.bet}** Memocoins ✅`);
        else if (player.lastBet > 0) lines.push(`💰 Mise à placer *(dernière mise : ${player.lastBet})*`);
        else lines.push("💰 Mise à placer");
      } else if (insurance) {
        const hand = player.hands[0] || null;
        if (hand) lines.push(`${L.bjFormatHandEmoji(hand.cards)} · **${L.bjHandTotal(hand.cards)}**`);
        lines.push(`💰 Mise : **${player.bet}** Memocoins`);
        const state = player.insurance > 0
          ? `🛡️ Assurance : **${player.insurance}** ✅`
          : (session.insurancePending.includes(player.userId) ? "🛡️ Assurance : à choisir ⏳" : "🛡️ Sans assurance");
        lines.push(state);
      } else {
        player.hands.forEach((hand, hi) => {
          const tag = player.hands.length > 1 ? `Main ${hi + 1} : ` : "";
          const activeHand = isTurn && player.handIndex === hi ? " 👈" : "";
          const tail = finished || hand.status === "done"
            ? `${bjResultLabel(hand.result)} ${formatSigned(hand.net)}`
            : bjHandStatusLabel(hand);
          lines.push(`${tag}${L.bjFormatHandEmoji(hand.cards)} · **${L.bjHandTotal(hand.cards)}** · ${tail}${activeHand}`);
        });
        const staked = player.hands.reduce((sum, h) => sum + (Number(h.bet) || 0), 0);
        if (staked > 0) lines.push(`💰 Mise : **${staked}** Memocoins`);
        if (player.insurance > 0) {
          lines.push(player.insurancePayout > 0
            ? `🛡️ Assurance gagnée : ${formatSigned(player.insurancePayout - player.insurance)}`
            : `🛡️ Assurance perdue : -${player.insurance}`);
        }
      }
      if (player.rounds > 0 && betting) lines.push(`🏆 Total : **${formatSigned(player.totalGain)}** Memocoins`);
      return { name, value: lines.join("\n"), inline: true };
    });

    const footer = `${session.mode === "solo" ? "Contre Zodi" : `Table multijoueur · ${session.players.length}/${L.BJ_MAX_PLAYERS} joueurs`} · Manche ${shownRound} · Croupier reste sur 17`;
    const embed = new EmbedBuilder()
      .setTitle(inLobby ? "🃏 Blackjack — Table" : `🃏 Blackjack — Manche ${shownRound}`)
      .setColor(finished ? 0xf39c12 : 0x27ae60)
      .setDescription((notice ? `${notice}\n\n` : "") + statusText)
      .addFields(
        { name: dealerName, value: dealerText, inline: true },
        ...seatFields
      )
      .setFooter({ text: footer })
      .setTimestamp();
    const rows = [];
    if (session.status === "lobby") {
      rows.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("feat_bj_join").setLabel("🙋 Rejoindre").setStyle(ButtonStyle.Success).setDisabled(session.players.length >= L.BJ_MAX_PLAYERS),
        new ButtonBuilder().setCustomId("feat_bj_start").setLabel("▶️ Lancer").setStyle(ButtonStyle.Primary).setDisabled(session.players.length < 2),
        navGames()
      ));
    } else if (betting) {
      rows.push(new ActionRowBuilder().addComponents(
        ...BJ_QUICK_BETS.map((amount) => new ButtonBuilder()
          .setCustomId(`feat_bj_bet_${amount}`)
          .setLabel(`💰 Miser ${amount}`)
          .setStyle(ButtonStyle.Success)),
        new ButtonBuilder().setCustomId("feat_bj_bet").setLabel("✏️ Autre mise").setStyle(ButtonStyle.Secondary)
      ));
      const extra = [];
      if (session.mode === "multi") {
        extra.push(new ButtonBuilder().setCustomId("feat_bj_join").setLabel("🙋 Rejoindre").setStyle(ButtonStyle.Secondary).setDisabled(session.players.length >= L.BJ_MAX_PLAYERS));
      }
      extra.push(navGames());
      rows.push(new ActionRowBuilder().addComponents(...extra));
    } else if (insurance) {
      rows.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("feat_bj_insure").setLabel("🛡️ Assurance").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("feat_bj_noinsure").setLabel("▶️ Continuer sans assurance").setStyle(ButtonStyle.Secondary),
        navGames()
      ));
    } else if (session.status === "playing") {
      const currentPlayer = session.players.find((p) => p.userId === session.currentPlayerId) || null;
      const hand = currentPlayer ? currentPlayer.hands[currentPlayer.handIndex] || null : null;
      const twoCards = Boolean(hand && hand.status === "playing" && hand.cards.length === 2);
      const canSplit = Boolean(twoCards && !hand.fromSplit && currentPlayer.hands.length < 2 && L.bjCanSplit(hand.cards));
      const canSurrender = Boolean(twoCards && !hand.fromSplit);
      rows.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("feat_bj_hit").setLabel("🂠 Tirer").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("feat_bj_stand").setLabel("✋ Rester").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("feat_bj_double").setLabel("⏬ Doubler").setStyle(ButtonStyle.Secondary).setDisabled(!twoCards),
        new ButtonBuilder().setCustomId("feat_bj_split").setLabel("✂️ Séparer").setStyle(ButtonStyle.Secondary).setDisabled(!canSplit),
        new ButtonBuilder().setCustomId("feat_bj_surrender").setLabel("🏳️ Abandonner").setStyle(ButtonStyle.Danger).setDisabled(!canSurrender)
      ));
      rows.push(new ActionRowBuilder().addComponents(navGames()));
    } else {
      rows.push(new ActionRowBuilder().addComponents(navGames()));
    }
    return { embed, components: rows };
  }

  function resolveBjInsurance(session) {
    const dealerNatural = L.bjIsNatural(session.dealerHand);
    for (const player of session.players) {
      if (player.insurance > 0) {
        if (dealerNatural) {
          player.insurancePayout = player.insurance * 3;
          ctx.addMemocoin(player.userId, player.insurancePayout);
        } else {
          player.insurancePayout = 0;
        }
      }
    }
    ctx.saveData();
    if (dealerNatural) {
      finishBjRound(session);
      return true;
    }
    session.status = "playing";
    advanceBjTurn(session);
    return false;
  }

  function finishBjRound(session) {
    const played = L.bjDealerPlay(session.dealerHand, session.deck);
    session.dealerHand = played.dealerHand;
    session.deck = played.deck;
    session.currentPlayerId = null;
    session.status = "finished";
    for (const player of session.players) {
      let returned = player.insurancePayout || 0;
      for (const hand of player.hands) {
        const outcome = hand.status === "surrender"
          ? "surrender"
          : L.bjOutcome(hand.cards, session.dealerHand, { playerNatural: hand.natural });
        const payout = L.bjPayout(hand.bet, outcome);
        hand.result = outcome;
        hand.payout = payout;
        hand.net = payout - hand.bet;
        hand.status = "done";
        if (payout > 0) ctx.addMemocoin(player.userId, payout);
        returned += payout;
      }
      player.returned = returned;
      player.net = returned - player.staked;
      player.totalGain += player.net;
      player.rounds += 1;
      player.status = "done";
      trackAction(player.userId, ["game", "bj"]);
    }
    ctx.saveData();
    session.lastSummary = bjFinishedNotice(session);
    openBjBetting(session);
    return session;
  }

  function advanceBjTurn(session) {
    if (session.status !== "playing") return;
    if (L.bjIsNatural(session.dealerHand)) {
      finishBjRound(session);
      return;
    }
    while (session.turnIndex < session.players.length) {
      const player = session.players[session.turnIndex];
      while (player.handIndex < player.hands.length) {
        const hand = player.hands[player.handIndex];
        if (hand.status === "playing") {
          session.currentPlayerId = player.userId;
          return;
        }
        player.handIndex += 1;
      }
      player.handIndex = 0;
      session.turnIndex += 1;
    }
    finishBjRound(session);
  }

  function dealBjRound(session) {
    if (!bjAllBet(session)) return false;
    session.round += 1;
    session.lastSummary = "";
    session.deck = L.bjCreateDeck();
    session.dealerHand = [L.bjDraw(session.deck), L.bjDraw(session.deck)].filter(Boolean);
    session.insurancePending = [];
    for (const player of session.players) {
      const cards = [L.bjDraw(session.deck), L.bjDraw(session.deck)].filter(Boolean);
      player.hands = [createBjHand(player.bet, cards, L.bjIsNatural(cards), false)];
      player.handIndex = 0;
      player.result = null;
      player.insurance = 0;
      player.insurancePayout = 0;
      player.staked = player.bet;
      player.returned = 0;
      player.net = 0;
      player.status = "playing";
      if (player.bet > 0) player.lastBet = player.bet;
    }
    session.turnIndex = 0;
    session.currentPlayerId = null;
    if (session.dealerHand[0] && String(session.dealerHand[0].rank || "").toUpperCase() === "A") {
      session.status = "insurance";
      session.insurancePending = session.players.map((p) => p.userId);
      return true;
    }
    session.status = "playing";
    advanceBjTurn(session);
    return true;
  }

  function getBjSession(messageId) {
    return messageId ? blackjackSessions.get(messageId) || null : null;
  }

  async function handleBjStart(interaction, userId, mode) {
    const messageId = interaction.message?.id || null;
    if (!messageId) {
      await notify(interaction, "❌ Impossible de lancer la partie sur ce message.");
      return null;
    }
    const session = createBjSession(mode, userId, messageId);
    blackjackSessions.set(messageId, session);
    if (mode === "solo") {
      return show(interaction, buildBjView(session));
    }
    return show(interaction, buildBjView(session, "Table créée : tu es déjà inscrit. Clique sur **Rejoindre** pour entrer (5 joueurs maximum)."));
  }

  async function handleBjJoin(interaction, userId) {
    const session = getBjSession(interaction.message?.id);
    if (!session || session.mode !== "multi") {
      await notify(interaction, "⌛ Cette table est expirée. Relance-la depuis le menu Blackjack.");
      return null;
    }
    if (session.status !== "lobby" && session.status !== "betting") {
      await notify(interaction, "⏳ La manche a déjà commencé. Attends la manche suivante pour rejoindre.");
      return null;
    }
    if (session.players.some((p) => p.userId === userId)) {
      await notify(interaction, "Tu es déjà à cette table.");
      return null;
    }
    if (session.players.length >= L.BJ_MAX_PLAYERS) {
      await notify(interaction, `❌ La table est complète (${L.BJ_MAX_PLAYERS} joueurs maximum).`);
      return null;
    }
    session.players.push(createBjPlayer(userId));
    return show(interaction, buildBjView(session, `🙋 <@${userId}> rejoint la table (${session.players.length}/${L.BJ_MAX_PLAYERS}).`));
  }

  async function handleBjLaunch(interaction, userId) {
    const session = getBjSession(interaction.message?.id);
    if (!session || session.mode !== "multi") {
      await notify(interaction, "⌛ Cette table est expirée. Relance-la depuis le menu Blackjack.");
      return null;
    }
    if (userId !== session.hostId) {
      await notify(interaction, "❌ Seul le créateur de la table peut lancer la partie.");
      return null;
    }
    if (session.status !== "lobby") {
      await notify(interaction, "⏳ La partie a déjà commencé.");
      return null;
    }
    if (session.players.length < 2) {
      await notify(interaction, "❌ Il faut au moins 2 joueurs pour lancer la partie.");
      return null;
    }
    session.status = "betting";
    return show(interaction, buildBjView(session, "✅ La partie commence !"));
  }

  async function handleBjBetOpen(interaction, userId) {
    const session = getBjSession(interaction.message?.id);
    if (!session) {
      await notify(interaction, "⌛ Cette partie est expirée. Relance-la depuis le menu Blackjack.");
      return null;
    }
    if (session.status !== "betting") {
      await notify(interaction, "⏳ Les mises sont fermées pour cette manche.");
      return null;
    }
    const player = session.players.find((p) => p.userId === userId);
    if (!player) {
      await notify(interaction, "❌ Tu n'es pas à cette table. Clique sur **Rejoindre** d'abord.");
      return null;
    }
    const balance = ctx.getTotalMemocoin(userId);
    const available = balance + (player.bet || 0);
    if (available < L.BJ_MIN_BET) {
      await notify(interaction, `❌ Il te faut au moins ${L.BJ_MIN_BET} Memocoins pour miser.`);
      return null;
    }
    const previous = player.bet > 0 ? player.bet : (player.lastBet || 0);
    const suggested = previous > 0
      ? Math.min(previous, available, L.BJ_MAX_BET)
      : Math.min(Math.max(L.BJ_MIN_BET, L.BJ_MAX_BET), available);
    const modal = new ModalBuilder()
      .setCustomId(`feat_modal_bj_bet_${session.messageId}`)
      .setTitle("Blackjack — ta mise");
    const input = new TextInputBuilder()
      .setCustomId("bet")
      .setLabel(`Mise en Memocoins (${L.BJ_MIN_BET} à ${L.BJ_MAX_BET})`)
      .setPlaceholder(`Tu as ${balance} Memocoins`)
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(12);
    if (suggested >= L.BJ_MIN_BET) input.setValue(String(suggested));
    modal.addComponents(new ActionRowBuilder().addComponents(input));
    return interaction.showModal(modal);
  }

  // Enregistre la mise d'un joueur (bouton de mise rapide ou fenêtre « Autre mise »).
  function applyBjBet(userId, session, player, bet) {
    const prev = Math.max(0, Math.floor(Number(player.bet) || 0));
    const available = ctx.getTotalMemocoin(userId) + prev;
    const error = L.bjBetError(bet, available);
    if (error) return { error };
    if (bet > prev) {
      const spent = ctx.spendMemocoinInventoryThenBank(userId, bet - prev);
      if (!spent) return { error: "❌ Tu n'as pas assez de Memocoins pour cette mise." };
    } else if (bet < prev) {
      ctx.addMemocoin(userId, prev - bet);
    }
    player.bet = bet;
    player.lastBet = bet;
    ctx.saveData();
    let notice = `💰 <@${userId}> mise ${bet} Memocoins.`;
    if (bjAllBet(session) && (session.mode === "solo" || session.players.length >= 2)) {
      dealBjRound(session);
      if (session.status === "playing") {
        notice += ` 🎲 Manche ${session.round} : les cartes sont distribuées !`;
      } else if (session.status === "insurance") {
        notice += ` 🎲 Manche ${session.round} : cartes distribuées. 🛡️ Le croupier montre un As : choix de l'assurance.`;
      } else {
        notice += ` 🎲 Manche ${session.round} terminée. Place ta mise pour la manche suivante.`;
      }
    } else if (session.mode === "multi") {
      notice += " En attente des autres mises.";
    }
    return { notice };
  }

  async function handleBjQuickBet(interaction, userId, amount) {
    const session = getBjSession(interaction.message?.id);
    if (!session) {
      await notify(interaction, "⌛ Cette partie est expirée. Relance-la depuis le menu Blackjack.");
      return null;
    }
    if (session.status !== "betting") {
      await notify(interaction, "⏳ Les mises sont fermées pour cette manche.");
      return null;
    }
    const player = session.players.find((p) => p.userId === userId);
    if (!player) {
      await notify(interaction, "❌ Tu n'es pas à cette table. Clique sur **Rejoindre** d'abord.");
      return null;
    }
    const result = applyBjBet(userId, session, player, amount);
    if (result.error) {
      await notify(interaction, result.error);
      return null;
    }
    return show(interaction, buildBjView(session, result.notice));
  }

  async function handleBjBetModal(modalInteraction, messageId) {
    const userId = modalInteraction.user?.id;
    const session = getBjSession(messageId);
    if (!session) {
      await notify(modalInteraction, "⌛ Cette partie est expirée. Relance-la depuis le menu Blackjack.");
      return;
    }
    if (session.status !== "betting") {
      await notify(modalInteraction, "⏳ Les mises sont fermées pour cette manche.");
      return;
    }
    const player = session.players.find((p) => p.userId === userId);
    if (!player) {
      await notify(modalInteraction, "❌ Tu n'es pas à cette table.");
      return;
    }
    const raw = String(modalInteraction.fields.getTextInputValue("bet") || "").replace(/[^0-9]/g, "");
    const bet = raw ? Number(raw) : NaN;
    const result = applyBjBet(userId, session, player, bet);
    if (result.error) {
      await notify(modalInteraction, result.error);
      return;
    }
    const notice = result.notice;
    const view = buildBjView(session, notice);
    try {
      if (modalInteraction.message?.edit) {
        await modalInteraction.message.edit({ embeds: [view.embed], components: view.components });
      }
    } catch (e) {}
    await notify(modalInteraction, notice);
  }

  async function handleBjInsuranceDecision(interaction, userId, take) {
    const session = getBjSession(interaction.message?.id);
    if (!session) {
      await notify(interaction, "⌛ Cette partie est expirée. Relance-la depuis le menu Blackjack.");
      return null;
    }
    if (session.status !== "insurance") {
      await notify(interaction, "⏳ L'assurance n'est plus disponible pour cette manche.");
      return show(interaction, buildBjView(session));
    }
    const player = session.players.find((p) => p.userId === userId);
    if (!player) {
      await notify(interaction, "❌ Cette partie ne te concerne pas.");
      return null;
    }
    if (!session.insurancePending.includes(userId)) {
      await notify(interaction, "Tu as déjà choisi pour l'assurance.");
      return null;
    }
    let notice = "";
    if (take) {
      const amount = L.bjInsuranceAmount(player.bet);
      if (amount <= 0) {
        await notify(interaction, "❌ Assurance impossible avec cette mise.");
        return null;
      }
      const spent = ctx.spendMemocoinInventoryThenBank(userId, amount);
      if (!spent) {
        await notify(interaction, `❌ Il te faut ${amount} Memocoins pour l'assurance. Choisis **Continuer sans assurance**.`);
        return null;
      }
      player.insurance = amount;
      player.staked += amount;
      notice = `🛡️ <@${userId}> prend l'assurance pour ${amount} Memocoins.`;
    } else {
      player.insurance = 0;
      notice = `✋ <@${userId}> continue sans assurance.`;
    }
    session.insurancePending = session.insurancePending.filter((id) => id !== userId);
    ctx.saveData();
    if (!session.insurancePending.length) {
      const dealerNatural = resolveBjInsurance(session);
      notice += dealerNatural
        ? "\n🎩 Le croupier a un blackjack ! L'assurance est payée 2 contre 1."
        : "\n🎩 Le croupier n'a pas de blackjack. L'assurance est perdue, la manche continue.";
    }
    return show(interaction, buildBjView(session, notice));
  }

  async function handleBjAction(interaction, userId, action) {
    const session = getBjSession(interaction.message?.id);
    if (!session) {
      await notify(interaction, "⌛ Cette partie est expirée. Relance-la depuis le menu Blackjack.");
      return null;
    }
    const player = session.players.find((p) => p.userId === userId);
    if (!player) {
      await notify(interaction, "❌ Cette partie ne te concerne pas.");
      return null;
    }
    if (session.status === "finished") {
      return show(interaction, buildBjView(session, "Cette manche est terminée. Place ta mise ci-dessous pour la manche suivante."));
    }
    if (session.status === "betting") {
      await notify(interaction, "⏳ Place d'abord ta mise avec un bouton de mise.");
      return null;
    }
    if (session.status === "insurance") {
      await notify(interaction, "🛡️ Choisis d'abord l'assurance ou **Continuer sans assurance**.");
      return null;
    }
    if (session.status !== "playing") {
      await notify(interaction, "⏳ La partie n'a pas encore commencé.");
      return null;
    }
    if (session.mode === "multi" && session.currentPlayerId !== userId) {
      await notify(interaction, "⏳ Ce n'est pas ton tour.");
      return null;
    }
    const hand = player.hands[player.handIndex] || null;
    if (!hand || hand.status !== "playing") {
      await notify(interaction, "Ta main est déjà terminée.");
      return null;
    }
    let notice = "";
    if (action === "hit") {
      const card = L.bjDraw(session.deck);
      if (card) hand.cards.push(card);
      const total = L.bjHandTotal(hand.cards);
      if (total > 21) {
        hand.status = "bust";
        notice = `💥 <@${userId}> tire ${L.bjCardLabel(card)} et dépasse 21 avec ${total}.`;
      } else if (total === 21) {
        hand.status = "stand";
        notice = `🎯 <@${userId}> tire ${L.bjCardLabel(card)} et atteint 21.`;
      } else {
        notice = `🂠 <@${userId}> tire ${L.bjCardLabel(card)} (${total}).`;
      }
    } else {
      hand.status = "stand";
      notice = `✋ <@${userId}> reste avec ${L.bjHandTotal(hand.cards)}.`;
    }
    if (hand.status !== "playing") player.handIndex += 1;
    advanceBjTurn(session);
    return show(interaction, buildBjView(session, notice));
  }

  async function handleBjDouble(interaction, userId) {
    const session = getBjSession(interaction.message?.id);
    if (!session) {
      await notify(interaction, "⌛ Cette partie est expirée. Relance-la depuis le menu Blackjack.");
      return null;
    }
    const player = session.players.find((p) => p.userId === userId);
    if (!player) {
      await notify(interaction, "❌ Cette partie ne te concerne pas.");
      return null;
    }
    if (session.status !== "playing") {
      await notify(interaction, "⏳ On ne peut pas doubler maintenant.");
      return null;
    }
    if (session.mode === "multi" && session.currentPlayerId !== userId) {
      await notify(interaction, "⏳ Ce n'est pas ton tour.");
      return null;
    }
    const hand = player.hands[player.handIndex] || null;
    if (!hand || hand.status !== "playing") {
      await notify(interaction, "Ta main est déjà terminée.");
      return null;
    }
    if (hand.cards.length !== 2) {
      await notify(interaction, "❌ On ne peut doubler que sur les 2 premières cartes.");
      return null;
    }
    const add = hand.bet;
    const spent = ctx.spendMemocoinInventoryThenBank(userId, add);
    if (!spent) {
      await notify(interaction, `❌ Il te faut ${add} Memocoins de plus pour doubler.`);
      return null;
    }
    hand.bet += add;
    player.staked += add;
    ctx.saveData();
    const card = L.bjDraw(session.deck);
    if (card) hand.cards.push(card);
    const total = L.bjHandTotal(hand.cards);
    hand.status = total > 21 ? "bust" : "stand";
    const notice = `⏬ <@${userId}> double sa mise (${hand.bet} Memocoins au total) et tire ${L.bjCardLabel(card)} (${total}).`;
    player.handIndex += 1;
    advanceBjTurn(session);
    return show(interaction, buildBjView(session, notice));
  }

  async function handleBjSplit(interaction, userId) {
    const session = getBjSession(interaction.message?.id);
    if (!session) {
      await notify(interaction, "⌛ Cette partie est expirée. Relance-la depuis le menu Blackjack.");
      return null;
    }
    const player = session.players.find((p) => p.userId === userId);
    if (!player) {
      await notify(interaction, "❌ Cette partie ne te concerne pas.");
      return null;
    }
    if (session.status !== "playing") {
      await notify(interaction, "⏳ On ne peut pas séparer maintenant.");
      return null;
    }
    if (session.mode === "multi" && session.currentPlayerId !== userId) {
      await notify(interaction, "⏳ Ce n'est pas ton tour.");
      return null;
    }
    const hand = player.hands[player.handIndex] || null;
    if (!hand || hand.status !== "playing") {
      await notify(interaction, "Ta main est déjà terminée.");
      return null;
    }
    if (hand.cards.length !== 2 || hand.fromSplit || player.hands.length >= 2 || !L.bjCanSplit(hand.cards)) {
      await notify(interaction, "❌ On ne peut séparer que 2 cartes de même valeur, une seule fois.");
      return null;
    }
    const add = hand.bet;
    const spent = ctx.spendMemocoinInventoryThenBank(userId, add);
    if (!spent) {
      await notify(interaction, `❌ Il te faut ${add} Memocoins de plus pour séparer.`);
      return null;
    }
    player.staked += add;
    const second = hand.cards.pop();
    const newHand = createBjHand(add, [second], false, true);
    hand.fromSplit = true;
    hand.natural = false;
    player.hands.splice(player.handIndex + 1, 0, newHand);
    const aces = L.bjCardValue(hand.cards[0]) === 11;
    for (const h of [hand, newHand]) {
      const c = L.bjDraw(session.deck);
      if (c) h.cards.push(c);
      if (aces) h.status = L.bjHandTotal(h.cards) > 21 ? "bust" : "stand";
    }
    ctx.saveData();
    const notice = aces
      ? `✂️ <@${userId}> sépare ses As : 2 mains de ${add} Memocoins, une seule carte chacune.`
      : `✂️ <@${userId}> sépare ses cartes : 2 mains de ${add} Memocoins chacune.`;
    advanceBjTurn(session);
    return show(interaction, buildBjView(session, notice));
  }

  async function handleBjSurrender(interaction, userId) {
    const session = getBjSession(interaction.message?.id);
    if (!session) {
      await notify(interaction, "⌛ Cette partie est expirée. Relance-la depuis le menu Blackjack.");
      return null;
    }
    const player = session.players.find((p) => p.userId === userId);
    if (!player) {
      await notify(interaction, "❌ Cette partie ne te concerne pas.");
      return null;
    }
    if (session.status !== "playing") {
      await notify(interaction, "⏳ On ne peut pas abandonner maintenant.");
      return null;
    }
    if (session.mode === "multi" && session.currentPlayerId !== userId) {
      await notify(interaction, "⏳ Ce n'est pas ton tour.");
      return null;
    }
    const hand = player.hands[player.handIndex] || null;
    if (!hand || hand.status !== "playing") {
      await notify(interaction, "Ta main est déjà terminée.");
      return null;
    }
    if (hand.cards.length !== 2 || hand.fromSplit) {
      await notify(interaction, "❌ On ne peut abandonner que sur les 2 premières cartes, avant toute action et sans séparation.");
      return null;
    }
    hand.status = "surrender";
    hand.result = "surrender";
    const notice = `🏳️ <@${userId}> abandonne : ${L.bjPayout(hand.bet, "surrender")} Memocoins sur ${hand.bet} lui sont rendus.`;
    player.handIndex += 1;
    advanceBjTurn(session);
    return show(interaction, buildBjView(session, notice));
  }

  // ---------- Pendu ----------
  function buildHangmanView(game, notice = "") {
    const guessed = new Set(game.guessed || []);
    const wrongLetters = (game.guessed || []).filter((ch) => !game.word.includes(ch)).join(" ");
    const lives = "❤️".repeat(Math.max(0, L.HANGMAN_MAX_ERRORS - game.wrong)) + "🖤".repeat(Math.min(L.HANGMAN_MAX_ERRORS, game.wrong));
    const statusText = game.status === "won"
      ? "🎉 Gagné ! Le mot était **" + game.word + "**."
      : game.status === "lost"
        ? "💀 Perdu ! Le mot était **" + game.word + "**."
        : "Devine le mot avant la potence : tu as droit à 6 erreurs.";
    const embed = new EmbedBuilder()
      .setTitle("🪢 Pendu")
      .setColor(game.status === "won" ? 0x2ecc71 : game.status === "lost" ? 0xe74c3c : 0x9b59b6)
      .setDescription((notice ? `${notice}\n\n` : "") + `${statusText}\n\n${L.hangmanMask(game.word, game.guessed)}`)
      .addFields(
        { name: "📂 Catégorie", value: game.cat, inline: true },
        { name: "❤️ Vies", value: `${lives} (${L.HANGMAN_MAX_ERRORS - game.wrong}/6)`, inline: true },
        { name: "❌ Lettres ratées", value: wrongLetters || "Aucune", inline: true },
        { name: "🔤 Lettres essayées", value: [...guessed].join(" ") || "Aucune", inline: false },
        { name: "🎁 Récompense", value: "250 Memocoins (0 ou 1 erreur), 150 (2 ou 3), 100 (4 ou 5)", inline: false }
      );
    const buttons = [];
    if (game.status === "playing") {
      buttons.push(new ButtonBuilder().setCustomId("feat_modal_hangman_letter").setLabel("✍️ Proposer une lettre").setStyle(ButtonStyle.Success));
    } else {
      buttons.push(new ButtonBuilder().setCustomId("feat_hangman_new").setLabel("🔄 Nouveau mot").setStyle(ButtonStyle.Success));
    }
    buttons.push(navGames());
    const row = new ActionRowBuilder().addComponents(...buttons);
    return { embed, components: [row] };
  }

  async function handleHangmanStart(interaction, userId) {
    const messageId = interaction.message?.id || null;
    if (!messageId) {
      await notify(interaction, "❌ Impossible de lancer le pendu sur ce message.");
      return null;
    }
    const picked = L.pickHangmanWord();
    const game = { word: picked.word, cat: picked.cat, guessed: [], wrong: 0, status: "playing", userId };
    hangmanGames.set(messageId, game);
    trackAction(userId, ["game", "pendu"]);
    return show(interaction, buildHangmanView(game));
  }

  async function handleHangmanLetterOpen(interaction, userId) {
    const messageId = interaction.message?.id || null;
    const game = messageId ? hangmanGames.get(messageId) : null;
    if (!game || game.status !== "playing") {
      await notify(interaction, "⌛ Cette partie est terminée ou expirée. Lance une nouvelle partie depuis le menu.");
      return null;
    }
    if (game.userId && game.userId !== userId) {
      await notify(interaction, "❌ Cette partie ne te concerne pas.");
      return null;
    }
    const modal = new ModalBuilder()
      .setCustomId(`feat_hangman_modal_${messageId}`)
      .setTitle("Pendu — propose une lettre");
    const input = new TextInputBuilder()
      .setCustomId("letter")
      .setLabel("Lettre (A à Z)")
      .setPlaceholder("Exemple : A")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMinLength(1)
      .setMaxLength(1);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
    return interaction.showModal(modal);
  }

  async function handleHangmanModal(modalInteraction) {
    const cid = modalInteraction.customId || "";
    const messageId = cid.slice("feat_hangman_modal_".length);
    const userId = modalInteraction.user?.id;
    const game = hangmanGames.get(messageId);
    if (!game) {
      await notify(modalInteraction, "⌛ Partie introuvable ou expirée. Relance le pendu depuis le menu Jeux.");
      return;
    }
    if (game.status !== "playing") {
      await notify(modalInteraction, "Cette partie est déjà terminée.");
      return;
    }
    const raw = String(modalInteraction.fields.getTextInputValue("letter") || "").trim().toUpperCase();
    const letter = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (!/^[A-Z]$/.test(letter)) {
      await notify(modalInteraction, "❌ Propose une seule lettre (A à Z).");
      return;
    }
    if (game.guessed.includes(letter)) {
      await notify(modalInteraction, `La lettre **${letter}** a déjà été essayée.`);
      return;
    }
    game.guessed.push(letter);
    let notice = "";
    let unlocked = [];
    if (game.word.includes(letter)) {
      const remaining = game.word.split("").filter((ch) => !game.guessed.includes(ch));
      if (remaining.length === 0) {
        game.status = "won";
        const reward = L.hangmanReward(game.wrong);
        grantMemocoins(userId, reward);
        unlocked = trackAction(userId, "pendu_win");
        notice = `✅ Lettre ${letter} trouvée ! +${reward} Memocoins.\n🤖 ${L.pickZodiComment("win")}`;
      } else {
        notice = `✅ Lettre ${letter} trouvée !`;
      }
    } else {
      game.wrong += 1;
      if (game.wrong >= L.HANGMAN_MAX_ERRORS) {
        game.status = "lost";
        notice = `❌ Lettre ${letter} absente... 6 erreurs, le pendu est complet !\n🤖 ${L.pickZodiComment("lose")}`;
      } else {
        notice = `❌ Lettre ${letter} absente. Il te reste ${L.HANGMAN_MAX_ERRORS - game.wrong} vie(s).`;
      }
    }
    const view = buildHangmanView(game, notice);
    try {
      if (modalInteraction.message?.edit) {
        await modalInteraction.message.edit({ embeds: [view.embed], components: view.components });
      }
    } catch (e) {}
    await notify(modalInteraction, `${notice}${unlocked.length ? `\n🏅 Succès débloqué : ${unlocked.map((u) => u.label).join(", ")}` : ""}`);
  }

  // ---------- Devinettes de Zodi ----------
  function ensureQuizQuestion(f) {
    if (!Number.isInteger(f.quiz.current) || f.quiz.current < 0 || f.quiz.current >= L.QUIZ_BANK.length) {
      f.quiz.current = Math.floor(Math.random() * L.QUIZ_BANK.length);
      f.quiz.showHint = false;
    }
    return f.quiz.current;
  }

  function buildQuizView(userId, notice = "") {
    const f = getUserState(userId);
    const index = ensureQuizQuestion(f);
    const question = L.QUIZ_BANK[index];
    const embed = new EmbedBuilder()
      .setTitle("🧠 Devinette de Zodi")
      .setColor(0xff9f45)
      .setDescription((notice ? `${notice}\n\n` : "") + `🤖 Zodi te demande :\n\n**${question.q}**`)
      .addFields(
        { name: "💡 Indice", value: f.quiz.showHint ? question.hint : "Clique sur « Indice » si tu bloques.", inline: false },
        { name: "🎁 Récompense", value: "200 Memocoins par bonne réponse. Zodi juge ta réponse.", inline: false }
      )
      .setFooter({ text: "Tu peux passer à une autre question, mais seule la bonne réponse rapporte des Memocoins." });
    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`feat_modal_quiz_answer_${index}`).setLabel("✍️ Répondre").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId("feat_quiz_hint").setLabel("💡 Indice").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("feat_quiz_new").setLabel("➡️ Autre question").setStyle(ButtonStyle.Secondary),
      navGames()
    );
    return { embed, components: [row1] };
  }

  async function handleQuizAnswerOpen(interaction, userId) {
    const f = getUserState(userId);
    const index = ensureQuizQuestion(f);
    const modal = new ModalBuilder()
      .setCustomId(`feat_quiz_modal_${index}_${interaction.message?.id || "0"}`)
      .setTitle("Devinette de Zodi — ta réponse");
    const input = new TextInputBuilder()
      .setCustomId("answer")
      .setLabel("Ta réponse")
      .setPlaceholder("Écris ta réponse ici")
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(80);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
    return interaction.showModal(modal);
  }

  async function handleQuizModal(modalInteraction) {
    const cid = modalInteraction.customId || "";
    const rest = cid.slice("feat_quiz_modal_".length);
    const [indexRaw, messageId] = rest.split("_");
    const index = Number(indexRaw);
    const userId = modalInteraction.user?.id;
    const question = L.QUIZ_BANK[index];
    if (!question || !userId) {
      await notify(modalInteraction, "❌ Question introuvable.");
      return;
    }
    const f = getUserState(userId);
    if (ensureQuizQuestion(f) !== index) {
      await notify(modalInteraction, "⏳ Cette question n'est plus la question en cours. Relance la devinette.");
      return;
    }
    const answer = modalInteraction.fields.getTextInputValue("answer");
    const correct = L.checkQuizAnswer(question, answer);
    let notice;
    let unlocked = [];
    if (correct) {
      f.quiz.current = (index + 1) % L.QUIZ_BANK.length;
      f.quiz.showHint = false;
      grantMemocoins(userId, 200);
      unlocked = trackAction(userId, ["quiz", "quiz_win"]);
      notice = `✅ Bonne réponse : **${question.answers[0]}** ! +200 Memocoins.\n🤖 ${L.pickZodiComment("quizWin")}\n\n➡️ Nouvelle question de Zodi :`;
    } else {
      f.quiz.showHint = true;
      notice = `❌ Non, ce n'est pas la bonne réponse.\n💡 Indice : ${question.hint}\n🤖 ${L.pickZodiComment("quizLose")}`;
      notice += `\n\n➡️ Réessaie :`;
    }
    ctx.saveData();
    const view = buildQuizView(userId, correct ? notice : "");
    if (!correct) {
      view.embed.setDescription(`${notice}\n\n🤖 Zodi te demande :\n\n**${question.q}**`);
    }
    try {
      if (modalInteraction.message?.edit) {
        await modalInteraction.message.edit({ embeds: [view.embed], components: view.components });
      }
    } catch (e) {}
    await notify(modalInteraction, `${notice}${unlocked.length ? `\n🏅 Succès débloqué : ${unlocked.map((u) => u.label).join(", ")}` : ""}`);
  }

  // ==========================
  // ROUTAGE DES INTERACTIONS feat_*
  // ==========================
  function findDisabledToggle(customId) {
    if (TOGGLE_SKIP_PREFIXES.some((prefix) => customId.startsWith(prefix))) return null;
    return GAME_TOGGLES.find((g) => state.toggles[g.key] && g.match(customId)) || null;
  }

  function detectTrackedKeys(customId) {
    if (customId === "dice_roll") return ["game", "dice"];
    if (customId === "coin_roll") return ["game", "coin"];
    if (customId === "roulette_spin" || customId === "slot_play" || customId === "casino_play") return ["game"];
    if (/^mc_(explore|mine_|chop_wood|harvest_crops|plant_|cave_continue|find_structure|nether_barter|smelt_|craft_)/.test(customId)) return ["mc"];
    if (customId === "dg_start") return ["game", "donjon"];
    if (customId === "pk_start") return ["pokemon"];
    if (customId === "zb_start" || customId === "zb_scavenge") return ["zombie"];
    return null;
  }

  function installTracking(interaction, userId, keys) {
    if (typeof interaction.update !== "function") return;
    const originalUpdate = interaction.update.bind(interaction);
    let tracked = false;
    interaction.update = async (options) => {
      const result = await originalUpdate(options);
      if (!tracked) {
        tracked = true;
        try {
          const unlocked = trackAction(userId, keys);
          if (unlocked.length) await notifyUnlocked(interaction, unlocked);
        } catch (e) {
          console.error("features: suivi d'action impossible:", e?.message || e);
        }
      }
      return result;
    };
  }

  async function routeFeatureComponent(interaction, customId, userId) {
    const isAdminAction = customId.startsWith("feat_admin_") || customId.startsWith("feat_toggle_") || customId === "feat_open_admin";
    if (isAdminAction && !ctx.isAdminUser(userId)) {
      await notify(interaction, "❌ Accès réservé (admin unique).");
      return;
    }
    // Propriétaire du message : sauf duel (rejoindre / jouer) et boutons de jeu à deux.
    const messageId = interaction.message?.id || null;
    const ownerId = messageId && ctx.ownerMap ? ctx.ownerMap.get(messageId) : null;
    const duelOpen = /^feat_(ttt|p4)_(join|again)$/.test(customId);
    const boardMove = /^feat_(ttt_cell_|p4_col_)/.test(customId);
    const bjOpen = /^feat_bj_(join|start|bet(_\d+)?|hit|stand|double|split|surrender|insure|noinsure)$/.test(customId);
    if (ownerId && ownerId !== userId && !duelOpen && !boardMove && !bjOpen) {
      await notify(interaction, "❌ Seul l'utilisateur de la commande peut utiliser ces boutons.");
      return;
    }

    // Navigation commune
    if (customId === "feat_open_main") return show(interaction, ctx.buildMainMenuView());
    if (customId === "feat_open_admin") return show(interaction, ctx.buildAdminMenuView());
    if (customId === "feat_open_games") {
      const view = typeof ctx.buildJeuxMenuView === "function" ? ctx.buildJeuxMenuView(userId) : ctx.buildMainMenuView();
      return show(interaction, view);
    }
    if (customId === "feat_open_shop") return show(interaction, ctx.buildShopHubView(userId));
    if (customId === "feat_open_hub") return show(interaction, buildHubView(userId));
    if (customId === "feat_open_help") return show(interaction, buildHelpView());
    if (customId.startsWith("feat_help_")) return show(interaction, buildHelpPageView(customId.slice("feat_help_".length)));
    if (customId === "feat_open_daily") return show(interaction, buildDailyView(userId));
    if (customId === "feat_open_quests") return show(interaction, buildQuestsView(userId));
    if (customId === "feat_open_achievements") return show(interaction, buildAchievementsView(userId));
    if (customId === "feat_open_lb") return show(interaction, buildLeaderboardView(userId, "coins"));
    if (customId.startsWith("feat_open_lb_")) return show(interaction, buildLeaderboardView(userId, customId.slice("feat_open_lb_".length)));
    if (customId === "feat_open_lottery") return show(interaction, buildLotteryView(userId));
    if (customId === "feat_open_raid") return show(interaction, buildRaidView(userId));
    if (customId === "feat_open_tournament") return show(interaction, buildTournamentView(userId));
    if (customId === "feat_open_pk_tournament") return show(interaction, buildPokemonTournamentView(userId));
    if (customId === "feat_open_event") return show(interaction, buildEventView(userId));
    if (customId === "feat_open_summary") return show(interaction, buildSummaryView(userId));

    // Actions activités
    if (customId === "feat_daily_claim") return handleDailyClaim(interaction, userId);
    if (customId === "feat_quests_claim") return handleQuestsClaim(interaction, userId);
    if (customId === "feat_lottery_buy_1") return handleLotteryBuy(interaction, userId, 1);
    if (customId === "feat_lottery_buy_5") return handleLotteryBuy(interaction, userId, 5);
    if (customId === "feat_raid_attack") return handleRaidAttack(interaction, userId);
    if (customId === "feat_event_claim") return handleEventClaim(interaction, userId);

    // Admin
    if (customId === "feat_admin_dashboard") return show(interaction, buildAdminDashboardView());
    if (customId === "feat_admin_toggles") return show(interaction, buildTogglesView());
    if (customId.startsWith("feat_toggle_")) {
      const key = customId.slice("feat_toggle_".length);
      const game = GAME_TOGGLES.find((g) => g.key === key);
      if (!game) {
        await notify(interaction, "❌ Jeu inconnu.");
        return show(interaction, buildTogglesView());
      }
      state.toggles[key] = !state.toggles[key];
      saveState();
      const label = `${game.label} : ${state.toggles[key] ? "désactivé ⛔" : "activé ✅"}`;
      return show(interaction, buildTogglesView(`🎛️ ${label}`));
    }

    // Magasin
    if (customId === "feat_modal_shop_search") {
      const modal = new ModalBuilder().setCustomId("feat_shop_search_modal").setTitle("Rechercher un article");
      const input = new TextInputBuilder()
        .setCustomId("query")
        .setLabel("Nom de l'article")
        .setPlaceholder("Exemple : diamant, reset, potion, bouclier…")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(60);
      modal.addComponents(new ActionRowBuilder().addComponents(input));
      return interaction.showModal(modal);
    }

    // Morpion
    if (customId === "feat_ttt") return show(interaction, boardMenuView("ttt"));
    if (customId === "feat_ttt_bot") return handleBoardStart(interaction, userId, "ttt", "bot");
    if (customId === "feat_ttt_duel") return handleBoardStart(interaction, userId, "ttt", "duel");
    if (customId === "feat_ttt_join") return handleBoardJoin(interaction, userId, "ttt");
    if (customId === "feat_ttt_again") return handleBoardAgain(interaction, userId, "ttt");
    if (customId.startsWith("feat_ttt_cell_")) return handleBoardMove(interaction, userId, "ttt", customId.slice("feat_ttt_cell_".length));

    // Puissance 4
    if (customId === "feat_p4") return show(interaction, boardMenuView("p4"));
    if (customId === "feat_p4_bot") return handleBoardStart(interaction, userId, "p4", "bot");
    if (customId === "feat_p4_duel") return handleBoardStart(interaction, userId, "p4", "duel");
    if (customId === "feat_p4_join") return handleBoardJoin(interaction, userId, "p4");
    if (customId === "feat_p4_again") return handleBoardAgain(interaction, userId, "p4");
    if (customId.startsWith("feat_p4_col_")) return handleBoardMove(interaction, userId, "p4", customId.slice("feat_p4_col_".length));

    // Blackjack
    if (customId === "feat_blackjack") return show(interaction, buildBlackjackMenuView());
    if (customId === "feat_bj_solo") return handleBjStart(interaction, userId, "solo");
    if (customId === "feat_bj_multi") return handleBjStart(interaction, userId, "multi");
    if (customId === "feat_bj_join") return handleBjJoin(interaction, userId);
    if (customId === "feat_bj_start") return handleBjLaunch(interaction, userId);
    if (customId === "feat_bj_bet") return handleBjBetOpen(interaction, userId);
    if (/^feat_bj_bet_\d+$/.test(customId)) return handleBjQuickBet(interaction, userId, Number(customId.slice("feat_bj_bet_".length)));
    if (customId === "feat_bj_hit") return handleBjAction(interaction, userId, "hit");
    if (customId === "feat_bj_stand") return handleBjAction(interaction, userId, "stand");
    if (customId === "feat_bj_double") return handleBjDouble(interaction, userId);
    if (customId === "feat_bj_split") return handleBjSplit(interaction, userId);
    if (customId === "feat_bj_surrender") return handleBjSurrender(interaction, userId);
    if (customId === "feat_bj_insure") return handleBjInsuranceDecision(interaction, userId, true);
    if (customId === "feat_bj_noinsure") return handleBjInsuranceDecision(interaction, userId, false);

    // Pendu
    if (customId === "feat_hangman") {
      const embed = new EmbedBuilder()
        .setTitle("🪢 Pendu")
        .setColor(0x9b59b6)
        .setDescription("Devine le mot caché avant d'avoir 6 erreurs.\n\nÀ chaque essai, propose une lettre. Les lettres trouvées s'affichent dans le mot.\n\n**Récompenses** : 250 Memocoins avec 0 ou 1 erreur, 150 avec 2 ou 3 erreurs, 100 avec 4 ou 5 erreurs.")
        .addFields({ name: "📂 Thèmes", value: "Minecraft, Pokémon, nature, espace, nourriture, animaux, jeux…", inline: false });
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("feat_hangman_new").setLabel("▶️ Jouer").setStyle(ButtonStyle.Success),
        navGames()
      );
      return show(interaction, { embed, components: [row] });
    }
    if (customId === "feat_hangman_new") return handleHangmanStart(interaction, userId);
    if (customId === "feat_modal_hangman_letter") return handleHangmanLetterOpen(interaction, userId);

    // Devinettes de Zodi
    if (customId === "feat_quiz") {
      trackAction(userId, "game");
      return show(interaction, buildQuizView(userId));
    }
    if (customId === "feat_quiz_new") {
      const f = getUserState(userId);
      const previous = f.quiz.current;
      let next = previous;
      for (let i = 0; i < 8 && next === previous; i++) next = Math.floor(Math.random() * L.QUIZ_BANK.length);
      f.quiz.current = next;
      f.quiz.showHint = false;
      ctx.saveData();
      return show(interaction, buildQuizView(userId));
    }
    if (customId === "feat_quiz_hint") {
      const f = getUserState(userId);
      ensureQuizQuestion(f);
      f.quiz.showHint = true;
      ctx.saveData();
      return show(interaction, buildQuizView(userId));
    }
    if (customId.startsWith("feat_modal_quiz_answer_")) return handleQuizAnswerOpen(interaction, userId);

    await notify(interaction, "❌ Action inconnue.");
  }

  async function handleComponent(interaction) {
    const customId = typeof interaction.customId === "string" ? interaction.customId : "";
    const userId = interaction.user?.id;
    if (!userId) return false;
    // Jeux coupés par l'admin (l'admin garde l'accès).
    if (!ctx.isAdminUser(userId)) {
      const disabled = findDisabledToggle(customId);
      if (disabled) {
        await notify(interaction, `⛔ ${disabled.label} est désactivé par l'administrateur.`);
        return true;
      }
    }
    if (customId.startsWith("feat_")) {
      try {
        await routeFeatureComponent(interaction, customId, userId);
      } catch (e) {
        console.error("features: erreur interaction:", e);
        await notify(interaction, "❌ Erreur pendant l'action. Réessaie depuis le menu.");
      }
      return true;
    }
    // Suivi des parties existantes (quêtes, tournoi, succès) au moment de la réponse.
    const keys = detectTrackedKeys(customId);
    if (keys) installTracking(interaction, userId, keys);
    return false;
  }

  async function handleModal(modalInteraction) {
    const cid = modalInteraction.customId || "";
    try {
      if (cid.startsWith("feat_hangman_modal_")) return await handleHangmanModal(modalInteraction);
      if (cid.startsWith("feat_quiz_modal_")) return await handleQuizModal(modalInteraction);
      if (cid.startsWith("feat_modal_bj_bet_")) return await handleBjBetModal(modalInteraction, cid.slice("feat_modal_bj_bet_".length));
      if (cid === "feat_shop_search_modal") {
        const query = modalInteraction.fields.getTextInputValue("query");
        const view = buildShopSearchView(query);
        try {
          if (modalInteraction.message?.edit) {
            await modalInteraction.message.edit({ embeds: [view.embed], components: view.components });
          }
        } catch (e) {}
        await notify(modalInteraction, `🔎 Recherche effectuée pour « ${String(query || "").trim()} ».`);
        return;
      }
      await notify(modalInteraction, "❌ Fenêtre inconnue.");
    } catch (e) {
      console.error("features: erreur modal:", e);
      await notify(modalInteraction, "❌ Erreur pendant le traitement de la fenêtre.");
    }
  }

  // ==========================
  // DÉMARRAGE (timers)
  // ==========================
  let jobsTimer = null;
  let backupTimer = null;

  function start() {
    try { rolloverWeekly(new Date()); } catch (e) { console.error("features: rollover au démarrage impossible:", e?.message || e); }
    try { runBackupIfDue(); } catch (e) {}
    if (!jobsTimer) {
      jobsTimer = setInterval(() => {
        try { runScheduledJobs(); } catch (e) { console.error("features: tâches planifiées:", e?.message || e); }
      }, JOB_INTERVAL_MS);
      if (typeof jobsTimer.unref === "function") jobsTimer.unref();
    }
    if (!backupTimer) {
      backupTimer = setInterval(() => {
        try { runBackupIfDue(); } catch (e) { console.error("features: sauvegarde:", e?.message || e); }
      }, BACKUP_CHECK_INTERVAL_MS);
      if (typeof backupTimer.unref === "function") backupTimer.unref();
    }
    // Une première passe après le démarrage du client Discord (annonces éventuelles).
    const kick = setTimeout(() => { try { runScheduledJobs(); } catch (e) {} }, 20000);
    if (typeof kick.unref === "function") kick.unref();
  }

  return {
    handleComponent,
    handleModal,
    start,
    // Exports utiles pour les tests et le diagnostic.
    _test: {
      getState: () => state,
      rolloverWeekly,
      runScheduledJobs,
      runBackupIfDue,
      trackAction,
      checkAchievements,
      buildTogglesView,
      findDisabledToggle,
      detectTrackedKeys,
      sessions,
      hangmanGames,
      blackjackSessions,
      buildBoardView
    }
  };
};
