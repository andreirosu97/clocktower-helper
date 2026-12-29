// UI strings. Character names and abilities are NOT translated here: they come from the script /
// official data, and match the English tokens of the physical game. A script JSON can override
// name and ability per character if a translated sheet is wanted.
const T = {
  en: {
    // status + join rejections
    connecting: 'connecting…', online: 'online', reconnecting: 'reconnecting…',
    lost: 'connection lost — retrying', notFound: 'room not found — retrying',
    noLocked: 'Too many wrong passwords. Try again in a minute.', noPw: 'Wrong password',
    noJoin: 'Cannot join this room', noKicked: 'Removed by the storyteller',
    libFail: 'Could not load the connection library. Check your internet and reload.',
    // teams
    team_townsfolk: 'Townsfolk', team_outsider: 'Outsiders', team_minion: 'Minions', team_demon: 'Demons',
    team_traveller: 'Travellers', team_fabled: 'Fabled', team_loric: 'Loric', team_unknown: 'Other',
    // shared
    room: 'Room', password: 'password', lobby: 'Lobby', night: 'Night', day: 'Day',
    good: 'good', evil: 'evil', voteUsed: 'vote used', chose: x => `chose: ${x}`,
    // storyteller
    startDay: 'Start day', startNight: n => `Start night ${n}`,
    setup: 'Setup', noScript: 'no script loaded', preset: 'Choose a script…', scriptFile: 'or script file',
    deal: 'Deal roles at random', sendRoles: 'Send roles to players', rolesSent: 'Roles sent ✓', closeRoom: 'Close room',
    setupWarn: x => `Setup-changing characters in play: ${x}. Adjust roles by hand.`,
    hint: 'Keep this screen hidden from players. Tap a player to edit, reorder seats, or message them.',
    spread: n => `Spread for ${n} players (have/need):`, pickHint: 'Tap characters to pick who is in town, then deal. Nothing picked = fully random.',
    bagMismatch: (b, n) => `${b} characters picked for ${n} players. Deal anyway?`,
    addBot: 'Add test bot',
    s1: 'Script', s2: n => `Players (${n})`, s3: 'Characters in town', s4: 'Deal and start',
    startGame: 'Start game', startAnyway: 'Not every player has been sent a role. Start anyway?',
    backSetup: 'Back to setup', menu: 'Menu', playersHint: 'Tap a player to change their seat, set a role by hand, or remove them. Only characters picked for the town can be set as a role.',
    characters: 'Characters', loadHint: 'Choose a script in Setup.', waiting: 'Waiting for players to join…',
    nightOrder: n => `Night ${n} order`, noScriptLoaded: 'No script loaded.',
    sees: x => `(sees ${x})`, thinks: '(thinks)', sleep: 'Sleep', wake: 'Wake',
    minioninfo: 'Minion info', minioninfoR: 'Minions learn each other and the Demon (7+ players).',
    demoninfo: 'Demon info', demoninfoR: 'Demon learns the Minions and 3 not-in-play good characters (7+ players).',
    minionPre: (d, m) => `Your Demon: ${d}. Minions: ${m}.`,
    demonPre: m => `Your Minions: ${m}. These characters are not in play:`, nobody: 'none',
    role: 'Role', none: 'none', playerSees: 'Player sees', sameAsRole: 'same as role',
    alignment: 'Alignment', byRole: 'by role', reminders: 'Reminders', tagsPh: 'poisoned, drunk',
    dead: 'Dead', ghostVote: 'Ghost vote used', seatL: '◀ seat', seatR: 'seat ▶', remove: 'Remove',
    nightMsg: 'Night message', textPh: 'Text shown to this player', showChars: 'Show characters', showPlayers: 'Show players',
    askChoose: 'Ask to choose', nothing: 'nothing', askPlayers: 'player(s)', askRoles: 'character(s)',
    wakeSend: 'Wake & send', putSleep: 'Put to sleep', close: 'Close', awake: 'Awake', asleep: 'Asleep',
    loadFirst: 'Choose a script first.', replaceRoles: 'Replace the roles already assigned?',
    confirmClose: 'Close this room? The game is lost.', confirmKick: 'Remove this player?',
    dataFail: 'Official role data unavailable. Only roles fully defined in the script will have text.',
    scriptFail: x => `Could not load script: ${x}`, notArray: 'script must be a JSON array',
    // player
    cancel: 'Cancel', openEyes: 'Open your eyes',
    choose: (n, players) => `Choose ${n} ${players ? 'player' : 'character'}${n > 1 ? 's' : ''}`,
    sent: 'Sent ✓', confirm: 'Confirm', closeEyes: 'Close your eyes.',
    keepOn: 'Keep this screen on. Your phone buzzes when you are woken.',
    noRole: 'No role yet — wait for the storyteller', tapShow: 'Tap to show your role', tapHide: 'tap to hide',
    youAre: evil => `you are ${evil ? 'evil' : 'good'}`, town: 'Town', you: '(you)', script: 'Script',
    leaveRoom: 'Leave room', confirmLeave: 'Leave this room?',
    // home
    tagline: 'Companion for the physical game. Not affiliated with The Pandemonium Institute.',
    joinRoom: 'Join a room', roomKey: 'Room key', pwPh: 'Password', namePh: 'Your name', join: 'Join',
    storyteller: 'Storyteller', choosePw: 'Choose a room password', createRoom: 'Create room',
  },
  ro: {
    connecting: 'se conectează…', online: 'conectat', reconnecting: 'se reconectează…',
    lost: 'conexiune pierdută — se reîncearcă', notFound: 'camera nu a fost găsită — se reîncearcă',
    noLocked: 'Prea multe parole greșite. Încearcă din nou peste un minut.', noPw: 'Parolă greșită',
    noJoin: 'Nu te poți alătura acestei camere', noKicked: 'Ai fost eliminat de povestitor',
    libFail: 'Biblioteca de conexiune nu s-a putut încărca. Verifică internetul și reîncarcă pagina.',
    team_townsfolk: 'Orășeni', team_outsider: 'Străini', team_minion: 'Acoliți', team_demon: 'Demoni',
    team_traveller: 'Călători', team_fabled: 'Legendari', team_loric: 'Loric', team_unknown: 'Altele',
    room: 'Camera', password: 'parola', lobby: 'Lobby', night: 'Noaptea', day: 'Ziua',
    good: 'bun', evil: 'rău', voteUsed: 'vot folosit', chose: x => `a ales: ${x}`,
    startDay: 'Începe ziua', startNight: n => `Începe noaptea ${n}`,
    setup: 'Pregătire', noScript: 'niciun script încărcat', preset: 'Alege un script…', scriptFile: 'sau fișier script',
    deal: 'Împarte rolurile aleatoriu', sendRoles: 'Trimite rolurile jucătorilor', rolesSent: 'Roluri trimise ✓', closeRoom: 'Închide camera',
    setupWarn: x => `Personaje în joc care schimbă pregătirea: ${x}. Ajustează rolurile manual.`,
    hint: 'Ține acest ecran ascuns de jucători. Atinge un jucător pentru a-l edita, a-i schimba locul sau a-i trimite un mesaj.',
    spread: n => `Distribuție pentru ${n} jucători (ales/necesar):`, pickHint: 'Atinge personajele ca să alegi cine e în oraș, apoi împarte. Nimic ales = complet aleatoriu.',
    bagMismatch: (b, n) => `${b} personaje alese pentru ${n} jucători. Împarți oricum?`,
    addBot: 'Adaugă bot de test',
    s1: 'Script', s2: n => `Jucători (${n})`, s3: 'Personaje în oraș', s4: 'Împarte și pornește',
    startGame: 'Începe jocul', startAnyway: 'Nu toți jucătorii au primit un rol. Pornești oricum?',
    backSetup: 'Înapoi la pregătire', menu: 'Meniu', playersHint: 'Atinge un jucător ca să-i schimbi locul, să-i dai un rol manual sau să-l elimini. Ca rol pot fi date doar personajele alese pentru oraș.',
    characters: 'Personaje', loadHint: 'Alege un script din Pregătire.', waiting: 'Se așteaptă jucătorii…',
    nightOrder: n => `Ordinea nopții ${n}`, noScriptLoaded: 'Niciun script încărcat.',
    sees: x => `(vede ${x})`, thinks: '(crede)', sleep: 'Adoarme', wake: 'Trezește',
    minioninfo: 'Informații Acoliți', minioninfoR: 'Acoliții se cunosc între ei și află cine e Demonul (7+ jucători).',
    demoninfo: 'Informații Demon', demoninfoR: 'Demonul află Acoliții și 3 personaje bune care nu sunt în joc (7+ jucători).',
    minionPre: (d, m) => `Demonul tău: ${d}. Acoliți: ${m}.`,
    demonPre: m => `Acoliții tăi: ${m}. Aceste personaje nu sunt în joc:`, nobody: 'nimeni',
    role: 'Rol', none: 'niciunul', playerSees: 'Jucătorul vede', sameAsRole: 'la fel ca rolul',
    alignment: 'Aliniere', byRole: 'după rol', reminders: 'Mementouri', tagsPh: 'otrăvit, beat',
    dead: 'Mort', ghostVote: 'Vot de fantomă folosit', seatL: '◀ loc', seatR: 'loc ▶', remove: 'Elimină',
    nightMsg: 'Mesaj de noapte', textPh: 'Text afișat acestui jucător', showChars: 'Arată personaje', showPlayers: 'Arată jucători',
    askChoose: 'Cere să aleagă', nothing: 'nimic', askPlayers: 'jucător(i)', askRoles: 'personaj(e)',
    wakeSend: 'Trezește și trimite', putSleep: 'Adoarme', close: 'Închide', awake: 'Treaz', asleep: 'Doarme',
    loadFirst: 'Alege mai întâi un script.', replaceRoles: 'Înlocuiești rolurile deja atribuite?',
    confirmClose: 'Închizi camera? Jocul se pierde.', confirmKick: 'Elimini acest jucător?',
    dataFail: 'Datele oficiale ale rolurilor nu sunt disponibile. Doar rolurile definite complet în script vor avea text.',
    scriptFail: x => `Scriptul nu a putut fi încărcat: ${x}`, notArray: 'scriptul trebuie să fie o listă JSON',
    cancel: 'Anulează', openEyes: 'Deschide ochii',
    choose: (n, players) => `Alege ${n} ${players ? (n > 1 ? 'jucători' : 'jucător') : (n > 1 ? 'personaje' : 'personaj')}`,
    sent: 'Trimis ✓', confirm: 'Confirmă', closeEyes: 'Închide ochii.',
    keepOn: 'Ține ecranul pornit. Telefonul vibrează când ești trezit.',
    noRole: 'Încă nu ai rol — așteaptă povestitorul', tapShow: 'Atinge pentru a-ți vedea rolul', tapHide: 'atinge pentru a ascunde',
    youAre: evil => `ești ${evil ? 'rău' : 'bun'}`, town: 'Orașul', you: '(tu)', script: 'Script',
    leaveRoom: 'Părăsește camera', confirmLeave: 'Părăsești camera?',
    tagline: 'Ajutor pentru jocul fizic. Fără legătură cu The Pandemonium Institute.',
    joinRoom: 'Intră într-o cameră', roomKey: 'Codul camerei', pwPh: 'Parola', namePh: 'Numele tău', join: 'Intră',
    storyteller: 'Povestitor', choosePw: 'Alege o parolă pentru cameră', createRoom: 'Creează camera',
  },
};

let lang = (typeof localStorage !== 'undefined' && localStorage.getItem('botc-lang'))
  || (typeof navigator !== 'undefined' && /^ro/i.test(navigator.language) ? 'ro' : 'en');
// Unknown keys fall through as-is (e.g. raw PeerJS error types).
function t(k, ...a) {
  const s = T[lang]?.[k] ?? T.en[k] ?? k;
  return typeof s === 'function' ? s(...a) : s;
}

if (typeof module !== 'undefined') module.exports = { T };
