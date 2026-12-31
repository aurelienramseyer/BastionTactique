export type Language = 'fr' | 'de' | 'en';

export const LANGUAGES: Language[] = ['fr', 'de', 'en'];

export interface TranslationPack {
  brandSub: string;
  goldUnit: string;
  goldCount: (n: number) => string;
  muteOnAria: string;
  muteOffAria: string;
  languageAria: string;
  titleTagline: string;
  playBtn: string;
  playLevelBtn: (lvl: number) => string;
  levelsBtn: (unlocked: number, total: number) => string;
  defensesBtn: string;
  controlsDrag: string;
  controlsSlice: string;
  controlsUpgrade: string;
  controlsEnter: string;
  menuAria: string;
  lvlShort: (lvl: number) => string;
  youLabel: (n: number) => string;
  towersLabel: (owned: number, total: number) => string;
  enemyLabel: (n: number) => string;
  restartAria: string;
  pauseAria: string;
  closeAria: string;
  towerBarracks: string;
  towerFast: string;
  towerBastion: string;
  towerCanvasBarracks: string;
  towerCanvasFast: string;
  towerCanvasBastion: string;
  unitsBtn: string;
  unitsBtnAria: string;
  towerMaxLevel: string;
  upgradeTowerBtn: (nextLvl: number, cost: number) => string;
  level1Tip: string;
  pauseTitle: string;
  resumeBtn: string;
  restartBtn: string;
  defensesWithGold: (gold: number) => string;
  returnTitleBtn: string;
  levelConquered: (lvl: number) => string;
  victoryTitle: string;
  statTime: string;
  statCaptures: string;
  statReward: string;
  nextLevelBtn: (lvl: number) => string;
  campaignCompleteBtn: string;
  replayBtn: string;
  defeatTitle: string;
  defeatHint: string;
  homeBtn: string;
  chooseLevelTitle: string;
  chooseLevelSub: (unlocked: number, total: number) => string;
  bestTime: (time: string) => string;
  upgradesTitle: string;
  upgradesSub: string;
  maxLabel: string;
  unitsTitle: string;
  unitsSub: string;
  colCost: string;
  colTower: string;
  colPower: string;
  colSpeed: string;
  popBlocked: string;
  popCaptured: string;
  popLost: string;
  resetGameBtn: string;
  resetConfirmHint: string;
  resetConfirmBtn: string;
  cancelBtn: string;
  resourceGold: string;
  resourceSilver: string;
  accountBtn: string;
  leaderboardBtn: string;
  authTitleLogin: string;
  authTitleSignup: string;
  authTabLogin: string;
  authTabSignup: string;
  authSubtitle: string;
  authRequiredSubtitle: string;
  authUsernameLabel: string;
  authUsernamePlaceholder: string;
  authPasswordLabel: string;
  authPasswordPlaceholder: string;
  authSubmitLogin: string;
  authSubmitSignup: string;
  authLoading: string;
  authShowPwd: string;
  authHidePwd: string;
  authLoggedTitle: string;
  authConnectedAs: string;
  authProgressLine: (lvl: number, stars: number, gold: number) => string;
  authSyncSaved: string;
  authSyncing: string;
  authSyncError: string;
  authLogoutBtn: string;
  authErrInvalidUsername: string;
  authErrWeakPassword: string;
  authErrInvalidCreds: string;
  authErrUserNotFound: string;
  authErrWrongPassword: string;
  authErrSwitchToSignup: string;
  authErrUsernameTaken: string;
  authErrProviderDisabled: string;
  authErrTooManyRequests: string;
  authErrGeneric: string;
  adminBadge: string;
  adminUnlockedSub: (total: number) => string;
  lbTitle: string;
  lbSub: string;
  lbColRank: string;
  lbColPlayer: string;
  lbColLevel: string;
  lbColStars: string;
  lbEmpty: string;
  lbLoading: string;
  lbError: string;
  lbYouBadge: string;
  lbRefreshBtn: string;
  upgradeMeta: Record<'production' | 'defense' | 'speed' | 'artillery', { label: string; shortDesc: string }>;
  unitNames: Record<1 | 2 | 3 | 4 | 5, { name: string; unlockHint: string }>;
  levelMeta: Record<number, { name: string; subtitle: string }>;
}

export const TRANSLATIONS: Record<Language, TranslationPack> = {
  fr: {
    brandSub: 'TACTIQUE',
    goldUnit: 'Or',
    goldCount: (n) => `${n} Or`,
    muteOnAria: 'Activer le son',
    muteOffAria: 'Couper le son',
    languageAria: 'Choisir la langue',
    titleTagline:
      'Tracez vos lignes d’assaut, coupez les renforts adverses et fortifiez vos tours pour conquérir chaque territoire.',
    playBtn: 'Jouer',
    playLevelBtn: (lvl) => `Jouer · Niv. ${lvl}`,
    levelsBtn: (u, t) => `Niveaux (${u}/${t})`,
    defensesBtn: 'Défenses',
    controlsDrag: 'Glisser pour relier',
    controlsSlice: 'Trancher un lien pour couper',
    controlsUpgrade: 'Double-clic pour améliorer',
    controlsEnter: 'Entrée jouer',
    menuAria: 'Menu principal',
    lvlShort: (lvl) => `Niv. ${lvl}`,
    youLabel: (n) => `Vous ${n}`,
    towersLabel: (o, t) => `Tours ${o}/${t}`,
    enemyLabel: (n) => `Rival ${n}`,
    restartAria: 'Recommencer le niveau',
    pauseAria: 'Pause',
    closeAria: 'Fermer',
    towerBarracks: 'Caserne',
    towerFast: 'Rapide',
    towerBastion: 'Bastion canon',
    towerCanvasBarracks: 'CASERNE',
    towerCanvasFast: 'RAPIDE',
    towerCanvasBastion: 'BASTION',
    unitsBtn: '5 unités',
    unitsBtnAria: 'Voir les 5 niveaux d’unités',
    towerMaxLevel: 'Tour Niv. Max',
    upgradeTowerBtn: (next, cost) => `Améliorer Niv. ${next} · ${cost} unités`,
    level1Tip: 'Glissez d’une tour bleue vers une tour grise pour l’attaquer',
    pauseTitle: 'Pause',
    resumeBtn: 'Reprendre',
    restartBtn: 'Recommencer',
    defensesWithGold: (g) => `Défenses (${g} Or)`,
    returnTitleBtn: 'Retour à l’accueil',
    levelConquered: (lvl) => `Niveau ${lvl} conquis`,
    victoryTitle: 'Victoire',
    statTime: 'Temps',
    statCaptures: 'Conquêtes',
    statReward: 'Récompense',
    nextLevelBtn: (lvl) => `Niveau suivant (${lvl})`,
    campaignCompleteBtn: 'Campagne terminée · Accueil',
    replayBtn: 'Rejouer',
    defeatTitle: 'Défaite',
    defeatHint:
      'Renforcez vos défenses ou prenez les tours neutres plus rapidement pour couper l’élan rival.',
    homeBtn: 'Accueil',
    chooseLevelTitle: 'Choisir un niveau',
    chooseLevelSub: (u, t) => `Progression sauvegardée · ${u}/${t} débloqués`,
    bestTime: (time) => `Record ${time}`,
    upgradesTitle: 'Amélioration des défenses',
    upgradesSub: 'Bonus permanents appliqués à tous les niveaux',
    maxLabel: 'Max',
    unitsTitle: 'Niveaux des unités',
    unitsSub: 'Améliorez vos tours pour déployer des unités plus puissantes',
    colCost: 'Coût',
    colTower: 'Tour',
    colPower: 'Force',
    colSpeed: 'Vitesse',
    popBlocked: 'Bloqué',
    popCaptured: 'Conquise',
    popLost: 'Perdue',
    resetGameBtn: 'Réinitialiser le jeu',
    resetConfirmHint: 'Effacer progression et renforcements ?',
    resetConfirmBtn: 'Tout réinitialiser',
    cancelBtn: 'Annuler',
    resourceGold: 'OR',
    resourceSilver: 'ARGENT',
    accountBtn: 'Compte',
    leaderboardBtn: 'Classement',
    authTitleLogin: 'Connexion joueur',
    authTitleSignup: 'Créer un compte',
    authTabLogin: 'Connexion',
    authTabSignup: 'Inscription',
    authSubtitle: 'Sauvegardez votre niveau, vos étoiles et tous vos upgrades pour reprendre plus tard.',
    authRequiredSubtitle: 'Connectez-vous ou créez un compte pour jouer, sauvegarder votre progression et rejoindre le classement.',
    authUsernameLabel: 'Nom d’utilisateur',
    authUsernamePlaceholder: 'ex. aurelien_92',
    authPasswordLabel: 'Mot de passe',
    authPasswordPlaceholder: '6 caractères minimum',
    authSubmitLogin: 'Se connecter',
    authSubmitSignup: 'Créer et sauvegarder',
    authLoading: 'Chargement…',
    authShowPwd: 'Afficher',
    authHidePwd: 'Masquer',
    authLoggedTitle: 'Mon compte',
    authConnectedAs: 'Connecté en tant que',
    authProgressLine: (lvl, stars, gold) => `Niveau ${lvl} · ${stars} étoiles · ${gold} Or`,
    authSyncSaved: 'Progression synchronisée',
    authSyncing: 'Synchronisation…',
    authSyncError: 'Sync hors ligne — sauvegarde locale active',
    authLogoutBtn: 'Se déconnecter',
    authErrInvalidUsername: '3 à 24 caractères (lettres, chiffres, _ ou - uniquement).',
    authErrWeakPassword: 'Le mot de passe doit contenir au moins 6 caractères.',
    authErrInvalidCreds: 'Mot de passe incorrect ou compte inexistant (vérifiez la saisie ou créez le compte).',
    authErrUserNotFound: 'Aucun compte trouvé avec ce nom d’utilisateur.',
    authErrWrongPassword: 'Mot de passe incorrect pour ce compte.',
    authErrSwitchToSignup: 'Créer ce compte',
    authErrUsernameTaken: 'Ce nom d’utilisateur est déjà utilisé.',
    authErrProviderDisabled:
      'La connexion par mot de passe n’est pas encore activée dans la console Firebase (Authentication → Sign-in method → Email/Password).',
    authErrTooManyRequests: 'Trop de tentatives. Réessayez dans quelques instants.',
    authErrGeneric: 'Connexion impossible pour le moment. Réessayez.',
    adminBadge: 'ADMIN',
    adminUnlockedSub: (total) => `Mode test : tous les ${total} niveaux sont débloqués.`,
    lbTitle: 'Classement',
    lbSub: 'Classés par niveau atteint, puis par nombre d’étoiles',
    lbColRank: '#',
    lbColPlayer: 'Joueur',
    lbColLevel: 'Niveau',
    lbColStars: 'Étoiles',
    lbEmpty: 'Aucun joueur classé pour le moment. Connectez-vous pour ouvrir le tableau !',
    lbLoading: 'Chargement du classement…',
    lbError: 'Impossible de charger le classement.',
    lbYouBadge: 'Vous',
    lbRefreshBtn: 'Actualiser',
    upgradeMeta: {
      production: {
        label: 'Recrutement',
        shortDesc: 'Vitesse de génération des unités',
      },
      defense: {
        label: 'Fortifications',
        shortDesc: 'Résistance de toutes vos tours',
      },
      speed: {
        label: 'Marche Rapide',
        shortDesc: 'Déplacement des escouades',
      },
      artillery: {
        label: 'Artillerie',
        shortDesc: 'Cadence & portée des bastions',
      },
    },
    unitNames: {
      1: { name: 'Soldat', unlockHint: 'Tour Niv. 1' },
      2: { name: 'Soldat fort', unlockHint: 'Tour Niv. 1–2' },
      3: { name: 'Voiture', unlockHint: 'Niv. 2 / Rapide' },
      4: { name: 'Char', unlockHint: 'Niv. 3 / Bastion' },
      5: { name: 'Char fort', unlockHint: 'Tour Niv. 3' },
    },
    levelMeta: {
      1: { name: 'Avant-poste', subtitle: 'Prenez le contrôle des tours neutres avant l’ennemi.' },
      2: { name: 'Double Pont', subtitle: 'Le bastion central protège les lignes d’assaut avec son artillerie.' },
      3: { name: 'Croisée des Vents', subtitle: 'Verrouillez la citadelle centrale et améliorez vos casernes.' },
      4: { name: 'Triade de l’Ocre', subtitle: 'Deux factions rivales se disputent les plaines en même temps.' },
      5: { name: 'Cœur Fortifié', subtitle: 'Encerclez la forteresse ennemie grâce à vos usines de renfort.' },
      6: { name: 'Plaine d’Émeraude', subtitle: 'Contrôlez les deux bastions d’artillerie au cœur du plateau.' },
      7: { name: 'Labyrinthe de Marbre', subtitle: 'Tranchez les lignes adverses pour couper les renforts.' },
      8: { name: 'Citadelle Suprême', subtitle: 'L’assaut final. Dominez les bastions et unifiez le royaume.' },
    },
  },
  de: {
    brandSub: 'TAKTIK',
    goldUnit: 'Gold',
    goldCount: (n) => `${n} Gold`,
    muteOnAria: 'Ton aktivieren',
    muteOffAria: 'Ton stummschalten',
    languageAria: 'Sprache wählen',
    titleTagline:
      'Ziehe Angriffslinien, durchtrenne feindlichen Nachschub und verstärke deine Türme, um jedes Gebiet zu erobern.',
    playBtn: 'Spielen',
    playLevelBtn: (lvl) => `Spielen · St. ${lvl}`,
    levelsBtn: (u, t) => `Level (${u}/${t})`,
    defensesBtn: 'Verteidigung',
    controlsDrag: 'Ziehen zum Verbinden',
    controlsSlice: 'Linie durchtrennen',
    controlsUpgrade: 'Doppelklick zum Verbessern',
    controlsEnter: 'Enter spielen',
    menuAria: 'Hauptmenü',
    lvlShort: (lvl) => `St. ${lvl}`,
    youLabel: (n) => `Du ${n}`,
    towersLabel: (o, t) => `Türme ${o}/${t}`,
    enemyLabel: (n) => `Gegner ${n}`,
    restartAria: 'Level neu starten',
    pauseAria: 'Pause',
    closeAria: 'Schließen',
    towerBarracks: 'Kaserne',
    towerFast: 'Schnell',
    towerBastion: 'Geschütz-Bastion',
    towerCanvasBarracks: 'KASERNE',
    towerCanvasFast: 'SCHNELL',
    towerCanvasBastion: 'BASTION',
    unitsBtn: '5 Einheiten',
    unitsBtnAria: 'Die 5 Einheitenstufen ansehen',
    towerMaxLevel: 'Turm Max.-Stufe',
    upgradeTowerBtn: (next, cost) => `Verbessern St. ${next} · ${cost} Einheiten`,
    level1Tip: 'Ziehe von einem blauen Turm zu einem grauen Turm, um anzugreifen',
    pauseTitle: 'Pause',
    resumeBtn: 'Weiter',
    restartBtn: 'Neu starten',
    defensesWithGold: (g) => `Verteidigung (${g} Gold)`,
    returnTitleBtn: 'Zurück zum Menü',
    levelConquered: (lvl) => `Level ${lvl} erobert`,
    victoryTitle: 'Sieg',
    statTime: 'Zeit',
    statCaptures: 'Eroberungen',
    statReward: 'Belohnung',
    nextLevelBtn: (lvl) => `Nächstes Level (${lvl})`,
    campaignCompleteBtn: 'Kampagne beendet · Menü',
    replayBtn: 'Nochmal',
    defeatTitle: 'Niederlage',
    defeatHint:
      'Stärke deine Verteidigung oder erobere neutrale Türme schneller, um den Gegner zu stoppen.',
    homeBtn: 'Menü',
    chooseLevelTitle: 'Level wählen',
    chooseLevelSub: (u, t) => `Fortschritt gespeichert · ${u}/${t} frei`,
    bestTime: (time) => `Rekord ${time}`,
    upgradesTitle: 'Verteidigung verbessern',
    upgradesSub: 'Dauerhafte Boni für alle Level',
    maxLabel: 'Max',
    unitsTitle: 'Einheitenstufen',
    unitsSub: 'Verbessere deine Türme für stärkere Einheiten',
    colCost: 'Kosten',
    colTower: 'Turm',
    colPower: 'Stärke',
    colSpeed: 'Tempo',
    popBlocked: 'Blockiert',
    popCaptured: 'Erobert',
    popLost: 'Verloren',
    resetGameBtn: 'Spiel zurücksetzen',
    resetConfirmHint: 'Fortschritt und Verstärkungen löschen?',
    resetConfirmBtn: 'Alles zurücksetzen',
    cancelBtn: 'Abbrechen',
    resourceGold: 'GOLD',
    resourceSilver: 'SILBER',
    accountBtn: 'Konto',
    leaderboardBtn: 'Rangliste',
    authTitleLogin: 'Anmelden',
    authTitleSignup: 'Konto erstellen',
    authTabLogin: 'Login',
    authTabSignup: 'Registrieren',
    authSubtitle: 'Speichere dein Level, deine Sterne und alle Upgrades für später.',
    authRequiredSubtitle: 'Melde dich an oder erstelle ein Konto, um zu spielen, deinen Fortschritt zu speichern und in der Rangliste zu erscheinen.',
    authUsernameLabel: 'Benutzername',
    authUsernamePlaceholder: 'z. B. max_taktik',
    authPasswordLabel: 'Passwort',
    authPasswordPlaceholder: 'Mindestens 6 Zeichen',
    authSubmitLogin: 'Anmelden',
    authSubmitSignup: 'Erstellen & speichern',
    authLoading: 'Lädt…',
    authShowPwd: 'Zeigen',
    authHidePwd: 'Verbergen',
    authLoggedTitle: 'Mein Konto',
    authConnectedAs: 'Angemeldet als',
    authProgressLine: (lvl, stars, gold) => `Level ${lvl} · ${stars} Sterne · ${gold} Gold`,
    authSyncSaved: 'Fortschritt synchronisiert',
    authSyncing: 'Synchronisiert…',
    authSyncError: 'Offline — lokal gespeichert',
    authLogoutBtn: 'Abmelden',
    authErrInvalidUsername: '3 bis 24 Zeichen (nur Buchstaben, Zahlen, _ oder -).',
    authErrWeakPassword: 'Das Passwort muss mindestens 6 Zeichen lang sein.',
    authErrInvalidCreds: 'Falsches Passwort oder Konto existiert nicht (Eingabe prüfen oder Konto erstellen).',
    authErrUserNotFound: 'Kein Konto mit diesem Benutzernamen gefunden.',
    authErrWrongPassword: 'Falsches Passwort für dieses Konto.',
    authErrSwitchToSignup: 'Dieses Konto erstellen',
    authErrUsernameTaken: 'Dieser Benutzername ist bereits vergeben.',
    authErrProviderDisabled:
      'Passwort-Login ist in der Firebase Console noch nicht aktiviert (Authentication → Sign-in method → Email/Password).',
    authErrTooManyRequests: 'Zu viele Versuche. Bitte kurz warten.',
    authErrGeneric: 'Anmeldung derzeit nicht möglich.',
    adminBadge: 'ADMIN',
    adminUnlockedSub: (total) => `Testmodus: alle ${total} Level sind freigeschaltet.`,
    lbTitle: 'Rangliste',
    lbSub: 'Sortiert nach erreichtem Level und dann nach Sternen',
    lbColRank: '#',
    lbColPlayer: 'Spieler',
    lbColLevel: 'Level',
    lbColStars: 'Sterne',
    lbEmpty: 'Noch keine Spieler in der Rangliste.',
    lbLoading: 'Rangliste wird geladen…',
    lbError: 'Rangliste konnte nicht geladen werden.',
    lbYouBadge: 'Du',
    lbRefreshBtn: 'Aktualisieren',
    upgradeMeta: {
      production: {
        label: 'Rekrutierung',
        shortDesc: 'Geschwindigkeit der Einheitenproduktion',
      },
      defense: {
        label: 'Befestigung',
        shortDesc: 'Widerstandskraft aller deiner Türme',
      },
      speed: {
        label: 'Eilmarsch',
        shortDesc: 'Tempo deiner Einheiten',
      },
      artillery: {
        label: 'Artillerie',
        shortDesc: 'Feuerrate & Reichweite der Bastionen',
      },
    },
    unitNames: {
      1: { name: 'Soldat', unlockHint: 'Turm St. 1' },
      2: { name: 'Starker Soldat', unlockHint: 'Turm St. 1–2' },
      3: { name: 'Fahrzeug', unlockHint: 'St. 2 / Schnell' },
      4: { name: 'Panzer', unlockHint: 'St. 3 / Bastion' },
      5: { name: 'Schwerer Panzer', unlockHint: 'Turm St. 3' },
    },
    levelMeta: {
      1: { name: 'Außenposten', subtitle: 'Erobere die neutralen Türme vor dem Gegner.' },
      2: { name: 'Doppelbrücke', subtitle: 'Die zentrale Bastion schützt die Linien mit Artillerie.' },
      3: { name: 'Windkreuz', subtitle: 'Sichere die zentrale Zitadelle und baue deine Kasernen aus.' },
      4: { name: 'Ocker-Triade', subtitle: 'Zwei rivalisierende Parteien kämpfen gleichzeitig um die Ebene.' },
      5: { name: 'Starkes Herz', subtitle: 'Umzingele die feindliche Festung mit deinen Schnell-Türmen.' },
      6: { name: 'Smaragdebene', subtitle: 'Kontrolliere beide Geschützbastionen im Herzen des Plateaus.' },
      7: { name: 'Marmorlabyrinth', subtitle: 'Durchtrenne feindliche Linien, um den Nachschub zu stoppen.' },
      8: { name: 'Oberste Zitadelle', subtitle: 'Der finale Sturm. Beherrsche die Bastionen und siege.' },
    },
  },
  en: {
    brandSub: 'TACTICS',
    goldUnit: 'Gold',
    goldCount: (n) => `${n} Gold`,
    muteOnAria: 'Unmute audio',
    muteOffAria: 'Mute audio',
    languageAria: 'Select language',
    titleTagline:
      'Draw attack lanes, cut enemy reinforcements, and fortify your towers to conquer every territory.',
    playBtn: 'Play',
    playLevelBtn: (lvl) => `Play · Lv. ${lvl}`,
    levelsBtn: (u, t) => `Levels (${u}/${t})`,
    defensesBtn: 'Defenses',
    controlsDrag: 'Drag to link',
    controlsSlice: 'Swipe across a lane to cut',
    controlsUpgrade: 'Double-click to upgrade',
    controlsEnter: 'Enter to play',
    menuAria: 'Main menu',
    lvlShort: (lvl) => `Lv. ${lvl}`,
    youLabel: (n) => `You ${n}`,
    towersLabel: (o, t) => `Towers ${o}/${t}`,
    enemyLabel: (n) => `Enemy ${n}`,
    restartAria: 'Restart level',
    pauseAria: 'Pause',
    closeAria: 'Close',
    towerBarracks: 'Barracks',
    towerFast: 'Fast',
    towerBastion: 'Cannon Bastion',
    towerCanvasBarracks: 'BARRACKS',
    towerCanvasFast: 'FAST',
    towerCanvasBastion: 'BASTION',
    unitsBtn: '5 units',
    unitsBtnAria: 'View all 5 unit tiers',
    towerMaxLevel: 'Tower Max Lv.',
    upgradeTowerBtn: (next, cost) => `Upgrade Lv. ${next} · ${cost} units`,
    level1Tip: 'Drag from a blue tower to a grey tower to attack',
    pauseTitle: 'Pause',
    resumeBtn: 'Resume',
    restartBtn: 'Restart',
    defensesWithGold: (g) => `Defenses (${g} Gold)`,
    returnTitleBtn: 'Back to menu',
    levelConquered: (lvl) => `Level ${lvl} conquered`,
    victoryTitle: 'Victory',
    statTime: 'Time',
    statCaptures: 'Captures',
    statReward: 'Reward',
    nextLevelBtn: (lvl) => `Next level (${lvl})`,
    campaignCompleteBtn: 'Campaign complete · Home',
    replayBtn: 'Replay',
    defeatTitle: 'Defeat',
    defeatHint:
      'Upgrade your defenses or capture neutral towers faster to break the enemy advance.',
    homeBtn: 'Home',
    chooseLevelTitle: 'Choose a level',
    chooseLevelSub: (u, t) => `Progress saved · ${u}/${t} unlocked`,
    bestTime: (time) => `Best ${time}`,
    upgradesTitle: 'Upgrade defenses',
    upgradesSub: 'Permanent bonuses applied to all levels',
    maxLabel: 'Max',
    unitsTitle: 'Unit tiers',
    unitsSub: 'Upgrade your towers to deploy stronger units',
    colCost: 'Cost',
    colTower: 'Tower',
    colPower: 'Power',
    colSpeed: 'Speed',
    popBlocked: 'Blocked',
    popCaptured: 'Captured',
    popLost: 'Lost',
    resetGameBtn: 'Reset game',
    resetConfirmHint: 'Clear progress and all upgrades?',
    resetConfirmBtn: 'Reset all',
    cancelBtn: 'Cancel',
    resourceGold: 'GOLD',
    resourceSilver: 'SILVER',
    accountBtn: 'Account',
    leaderboardBtn: 'Ranking',
    authTitleLogin: 'Player sign in',
    authTitleSignup: 'Create account',
    authTabLogin: 'Sign in',
    authTabSignup: 'Sign up',
    authSubtitle: 'Save your level progress, stars, and all purchased upgrades to resume anytime.',
    authRequiredSubtitle: 'Sign in or create an account to play, save your progress, and appear on the leaderboard.',
    authUsernameLabel: 'Username',
    authUsernamePlaceholder: 'e.g. commander_42',
    authPasswordLabel: 'Password',
    authPasswordPlaceholder: 'At least 6 characters',
    authSubmitLogin: 'Sign in',
    authSubmitSignup: 'Create & save',
    authLoading: 'Loading…',
    authShowPwd: 'Show',
    authHidePwd: 'Hide',
    authLoggedTitle: 'My account',
    authConnectedAs: 'Signed in as',
    authProgressLine: (lvl, stars, gold) => `Level ${lvl} · ${stars} stars · ${gold} Gold`,
    authSyncSaved: 'Progress synced',
    authSyncing: 'Syncing…',
    authSyncError: 'Offline — local save active',
    authLogoutBtn: 'Sign out',
    authErrInvalidUsername: '3 to 24 characters (letters, numbers, _ or - only).',
    authErrWeakPassword: 'Password must be at least 6 characters long.',
    authErrInvalidCreds: 'Wrong password or account does not exist (check your input or create the account).',
    authErrUserNotFound: 'No account found with that username.',
    authErrWrongPassword: 'Incorrect password for this account.',
    authErrSwitchToSignup: 'Create this account',
    authErrUsernameTaken: 'That username is already taken.',
    authErrProviderDisabled:
      'Email/Password login is not enabled yet in Firebase Console (Authentication → Sign-in method → Email/Password).',
    authErrTooManyRequests: 'Too many attempts. Please wait a moment.',
    authErrGeneric: 'Unable to sign in right now. Please try again.',
    adminBadge: 'ADMIN',
    adminUnlockedSub: (total) => `Test mode: all ${total} levels are unlocked.`,
    lbTitle: 'Leaderboard',
    lbSub: 'Ranked by level reached, then total stars earned',
    lbColRank: '#',
    lbColPlayer: 'Player',
    lbColLevel: 'Level',
    lbColStars: 'Stars',
    lbEmpty: 'No ranked players yet. Sign in to claim the first spot!',
    lbLoading: 'Loading leaderboard…',
    lbError: 'Unable to load leaderboard.',
    lbYouBadge: 'You',
    lbRefreshBtn: 'Refresh',
    upgradeMeta: {
      production: {
        label: 'Recruitment',
        shortDesc: 'Unit generation speed',
      },
      defense: {
        label: 'Fortifications',
        shortDesc: 'Durability of all your towers',
      },
      speed: {
        label: 'Forced March',
        shortDesc: 'Movement speed of squads',
      },
      artillery: {
        label: 'Artillery',
        shortDesc: 'Fire rate & range of bastions',
      },
    },
    unitNames: {
      1: { name: 'Soldier', unlockHint: 'Tower Lv. 1' },
      2: { name: 'Heavy Soldier', unlockHint: 'Tower Lv. 1–2' },
      3: { name: 'Scout Car', unlockHint: 'Lv. 2 / Fast' },
      4: { name: 'Tank', unlockHint: 'Lv. 3 / Bastion' },
      5: { name: 'Heavy Tank', unlockHint: 'Tower Lv. 3' },
    },
    levelMeta: {
      1: { name: 'Outpost', subtitle: 'Capture neutral towers before the enemy does.' },
      2: { name: 'Twin Bridges', subtitle: 'The central bastion covers attack lines with artillery.' },
      3: { name: 'Crosswinds', subtitle: 'Lock down the central citadel and upgrade your barracks.' },
      4: { name: 'Ochre Triad', subtitle: 'Two rival factions fight over the plains at once.' },
      5: { name: 'Fortified Core', subtitle: 'Encircle the enemy fortress using fast towers.' },
      6: { name: 'Emerald Plain', subtitle: 'Control both artillery bastions at the heart of the plateau.' },
      7: { name: 'Marble Maze', subtitle: 'Slice enemy supply lines to cut off reinforcements.' },
      8: { name: 'Supreme Citadel', subtitle: 'The final assault. Command the bastions and win.' },
    },
  },
};

export function detectDefaultLanguage(): Language {
  if (typeof navigator === 'undefined') return 'fr';
  const code = (navigator.language || 'fr').toLowerCase();
  if (code.startsWith('de')) return 'de';
  if (code.startsWith('en')) return 'en';
  return 'fr';
}

export function isLanguage(v: unknown): v is Language {
  return v === 'fr' || v === 'de' || v === 'en';
}
