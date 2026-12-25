/**
 * Everything Capri can do on the phone, for the Help screen: a title, how to ask for it ({say} is the
 * example phrase) and the example itself, in each of her languages. Like Capri Desktop's catalog
 * (src/shared/capabilities.ts there), with the phone's own features.
 */
import type { Lang } from '../langs'

export type HelpCategory = 'talk' | 'phone' | 'pc' | 'move' | 'floating' | 'app'

export interface HelpItem {
  id: string
  category: HelpCategory
  /** Needs a paired PC */
  pc?: boolean
  /** Android only */
  android?: boolean
  /** iPhone only */
  ios?: boolean
  /** The example phrase per language (none: it's a setting, not something you say) */
  say?: Record<Lang, string>
  /** [title, how to use it] per language */
  text: Record<Lang, [string, string]>
}

export const HELP_CATEGORIES: Record<HelpCategory, Record<Lang, string>> = {
  talk: { en: 'Talking', es: 'Hablar', pt: 'Conversar', fr: 'Parler', de: 'Sprechen', it: 'Parlare', ja: '会話', ko: '대화', ru: 'Разговор', zh: '对话' },
  phone: { en: 'Your phone', es: 'Tu celu', pt: 'Seu celular', fr: 'Ton téléphone', de: 'Dein Handy', it: 'Il tuo telefono', ja: 'スマホ', ko: '휴대폰', ru: 'Телефон', zh: '你的手机' },
  pc: { en: 'Your PC', es: 'Tu PC', pt: 'Seu PC', fr: 'Ton PC', de: 'Dein PC', it: 'Il tuo PC', ja: 'PC', ko: 'PC', ru: 'Твой ПК', zh: '你的电脑' },
  move: { en: 'Where I am', es: 'Dónde estoy', pt: 'Onde estou', fr: 'Où je suis', de: 'Wo ich bin', it: 'Dove sono', ja: 'いる場所', ko: '내 위치', ru: 'Где я', zh: '我在哪' },
  floating: { en: 'Floating Capri', es: 'Capri flotante', pt: 'Capri flutuante', fr: 'Capri flottante', de: 'Schwebende Capri', it: 'Capri fluttuante', ja: 'フローティング', ko: '떠다니는 Capri', ru: 'Парящая Capri', zh: '悬浮 Capri' },
  app: { en: 'The app', es: 'La app', pt: 'O app', fr: "L'appli", de: 'Die App', it: "L'app", ja: 'アプリ', ko: '앱', ru: 'Приложение', zh: '应用' }
}

export const HELP_ITEMS: HelpItem[] = [
  {
    id: 'chat',
    category: 'talk',
    say: { en: 'how are you?', es: '¿cómo estás?', pt: 'como você está?', fr: 'ça va ?', de: 'wie geht’s dir?', it: 'come stai?', ja: '元気？', ko: '잘 지내?', ru: 'как дела?', zh: '你好吗？' },
    text: {
      en: ['Talk to me', 'Type or hold the mic and say {say}. Talk in any language: I answer in the one you use.'],
      es: ['Hablarme', 'Escribime o mantené el micrófono y decime {say}. Hablame en cualquier idioma: te contesto en el que uses.'],
      pt: ['Falar comigo', 'Escreva ou segure o microfone e diga {say}. Fale em qualquer idioma: eu respondo no mesmo.'],
      fr: ['Me parler', 'Écris ou maintiens le micro et dis {say}. Parle dans n’importe quelle langue : je réponds dans la tienne.'],
      de: ['Mit mir reden', 'Schreib oder halt das Mikro und sag {say}. Sprich in jeder Sprache: Ich antworte in deiner.'],
      it: ['Parlami', 'Scrivi o tieni premuto il microfono e dimmi {say}. Parla in qualsiasi lingua: rispondo nella tua.'],
      ja: ['話しかける', '文字を打つか、マイクを長押しして{say}と言ってね。どの言語でもOK、同じ言語で答えるよ。'],
      ko: ['말 걸기', '입력하거나 마이크를 길게 누르고 {say}라고 말해 봐. 어떤 언어든 돼, 같은 언어로 대답할게.'],
      ru: ['Поговорить', 'Напиши или удерживай микрофон и скажи {say}. Говори на любом языке: я отвечу на твоём.'],
      zh: ['和我聊天', '打字或按住麦克风说{say}。用任何语言都行，我会用同样的语言回答。']
    }
  },
  {
    id: 'open-app',
    category: 'phone',
    say: { en: 'open WhatsApp', es: 'abrí WhatsApp', pt: 'abre o WhatsApp', fr: 'ouvre WhatsApp', de: 'öffne WhatsApp', it: 'apri WhatsApp', ja: 'WhatsAppを開いて', ko: 'WhatsApp 열어', ru: 'открой WhatsApp', zh: '打开 WhatsApp' },
    text: {
      en: ['Open apps', 'Say {say} with any app you have installed. If it isn’t there, I open it on the web.'],
      es: ['Abrir apps', 'Decime {say} con cualquier app que tengas. Si no está instalada, te la abro en la web.'],
      pt: ['Abrir apps', 'Diga {say} com qualquer app instalado. Se não estiver, abro na web.'],
      fr: ['Ouvrir des applis', 'Dis {say} avec n’importe quelle appli installée. Si elle n’y est pas, je l’ouvre sur le web.'],
      de: ['Apps öffnen', 'Sag {say} mit jeder installierten App. Ist sie nicht da, öffne ich sie im Web.'],
      it: ['Aprire app', 'Dimmi {say} con qualsiasi app installata. Se non c’è, la apro sul web.'],
      ja: ['アプリを開く', '入っているアプリなら{say}みたいに言ってね。なければWebで開くよ。'],
      ko: ['앱 열기', '설치된 앱이면 {say}처럼 말해 줘. 없으면 웹으로 열게.'],
      ru: ['Открыть приложение', 'Скажи {say} с любым установленным приложением. Если его нет, открою в браузере.'],
      zh: ['打开应用', '对任何已安装的应用说{say}。没有的话我会在网页上打开。']
    }
  },
  {
    id: 'music',
    category: 'phone',
    say: { en: 'play some synthwave', es: 'poné algo de synthwave', pt: 'toca um synthwave', fr: 'mets de la synthwave', de: 'spiel etwas Synthwave', it: 'metti un po’ di synthwave', ja: 'シンセウェーブをかけて', ko: '신스웨이브 틀어 줘', ru: 'включи синтвейв', zh: '放点合成波' },
    text: {
      en: ['Music', 'Say {say}, or name a song or artist. Add "on Spotify" or "on YouTube" to pick where.'],
      es: ['Música', 'Decime {say}, o un tema o artista. Agregá "en Spotify" o "en YouTube" para elegir dónde.'],
      pt: ['Música', 'Diga {say}, ou uma música ou artista. Acrescente "no Spotify" ou "no YouTube" para escolher onde.'],
      fr: ['Musique', 'Dis {say}, ou un titre ou un artiste. Ajoute « sur Spotify » ou « sur YouTube » pour choisir où.'],
      de: ['Musik', 'Sag {say} oder nenn einen Song oder Künstler. Mit „auf Spotify“ oder „auf YouTube“ wählst du, wo.'],
      it: ['Musica', 'Dimmi {say}, o una canzone o un artista. Aggiungi "su Spotify" o "su YouTube" per scegliere dove.'],
      ja: ['音楽', '{say}と言うか、曲名やアーティスト名を言ってね。「Spotifyで」「YouTubeで」で場所も選べるよ。'],
      ko: ['음악', '{say}라고 하거나 노래나 가수 이름을 말해 줘. "Spotify에서", "YouTube에서"로 어디서 틀지 고를 수 있어.'],
      ru: ['Музыка', 'Скажи {say} или назови песню или исполнителя. Добавь «в Spotify» или «на YouTube», чтобы выбрать где.'],
      zh: ['音乐', '说{say}，或者说歌名、歌手。加上“在 Spotify 上”或“在 YouTube 上”来选平台。']
    }
  },
  {
    id: 'timer',
    category: 'phone',
    android: true,
    say: { en: 'timer for 10 minutes', es: 'timer de 10 minutos', pt: 'timer de 10 minutos', fr: 'minuteur de 10 minutes', de: 'Timer für 10 Minuten', it: 'timer di 10 minuti', ja: '10分のタイマー', ko: '10분 타이머', ru: 'таймер на 10 минут', zh: '定时10分钟' },
    text: {
      en: ['Timers and alarms', 'Say {say} or "set an alarm for 7:30". They go to your clock app.'],
      es: ['Timers y alarmas', 'Decime {say} o "poneme una alarma a las 7:30". Quedan en la app del reloj.'],
      pt: ['Timers e alarmes', 'Diga {say} ou "alarme às 7:30". Ficam no app do relógio.'],
      fr: ['Minuteurs et alarmes', 'Dis {say} ou « alarme à 7 h 30 ». Ils vont dans l’appli Horloge.'],
      de: ['Timer und Wecker', 'Sag {say} oder „Wecker um 7:30“. Sie landen in der Uhr-App.'],
      it: ['Timer e sveglie', 'Dimmi {say} o "sveglia alle 7:30". Finiscono nell’app Orologio.'],
      ja: ['タイマーとアラーム', '{say}や「7時30分にアラーム」と言ってね。時計アプリに入るよ。'],
      ko: ['타이머와 알람', '{say}나 "7시 30분에 알람"이라고 말해 줘. 시계 앱에 들어가.'],
      ru: ['Таймеры и будильники', 'Скажи {say} или «будильник на 7:30». Они попадут в приложение Часы.'],
      zh: ['定时器和闹钟', '说{say}或“7点30分的闹钟”。会设在时钟应用里。']
    }
  },
  {
    id: 'timerIos',
    category: 'phone',
    ios: true,
    say: { en: 'timer for 10 minutes', es: 'timer de 10 minutos', pt: 'timer de 10 minutos', fr: 'minuteur de 10 minutes', de: 'Timer für 10 Minuten', it: 'timer di 10 minuti', ja: '10分のタイマー', ko: '10분 타이머', ru: 'таймер на 10 минут', zh: '定时10分钟' },
    text: {
      en: ['Timers and alarms', 'Say {say} or "set an alarm for 7:30". The iPhone doesn\'t let me use the Clock app, so they ring as my notifications: allow them, and keep the iPhone off silent.'],
      es: ['Timers y alarmas', 'Decime {say} o "poneme una alarma a las 7:30". El iPhone no me deja usar la app Reloj, así que suenan como notificaciones mías: permitilas y no dejes el iPhone en silencio.'],
      pt: ['Timers e alarmes', 'Diga {say} ou "alarme às 7:30". O iPhone não me deixa usar o app Relógio, então eles tocam como notificações minhas: permita e não deixe o iPhone no silencioso.'],
      fr: ['Minuteurs et alarmes', 'Dis {say} ou « alarme à 7 h 30 ». L’iPhone ne me laisse pas utiliser l’appli Horloge, alors ils sonnent en notifications : autorise-les et ne mets pas l’iPhone en silencieux.'],
      de: ['Timer und Wecker', 'Sag {say} oder „Wecker um 7:30“. Das iPhone lässt mich nicht an die Uhr-App, also klingeln sie als meine Mitteilungen: erlaub sie und schalt das iPhone nicht stumm.'],
      it: ['Timer e sveglie', 'Dimmi {say} o "sveglia alle 7:30". L’iPhone non mi fa usare l’app Orologio, quindi suonano come mie notifiche: consentile e non mettere l’iPhone in silenzioso.'],
      ja: ['タイマーとアラーム', '{say}や「7時30分にアラーム」と言ってね。iPhoneでは時計アプリを使えないから、私の通知で鳴らすよ。通知を許可して、消音にしないでね。'],
      ko: ['타이머와 알람', '{say}나 "7시 30분에 알람"이라고 말해 줘. 아이폰에서는 시계 앱을 못 써서 내 알림으로 울려. 알림을 허용하고 무음으로 두지 마.'],
      ru: ['Таймеры и будильники', 'Скажи {say} или «будильник на 7:30». iPhone не пускает меня в Часы, поэтому они звенят моими уведомлениями: разреши их и не ставь беззвучный режим.'],
      zh: ['定时器和闹钟', '说{say}或“7点30分的闹钟”。iPhone 不让我用时钟应用，所以会用我的通知提醒：请允许通知，并且别开静音。']
    }
  },
  {
    id: 'search',
    category: 'phone',
    say: { en: 'search how to make pizza', es: 'buscá cómo hacer pizza', pt: 'pesquisa como fazer pizza', fr: 'cherche comment faire une pizza', de: 'such wie man Pizza macht', it: 'cerca come fare la pizza', ja: 'ピザの作り方を検索して', ko: '피자 만드는 법 검색해 줘', ru: 'найди как сделать пиццу', zh: '搜索怎么做披萨' },
    text: {
      en: ['Search, maps and calls', 'Say {say}, "take me to the airport" or "call" and a number.'],
      es: ['Buscar, mapas y llamadas', 'Decime {say}, "llevame al aeropuerto" o "llamá" y un número.'],
      pt: ['Busca, mapas e ligações', 'Diga {say}, "me leva ao aeroporto" ou "liga" e um número.'],
      fr: ['Recherche, cartes et appels', 'Dis {say}, « emmène-moi à l’aéroport » ou « appelle » et un numéro.'],
      de: ['Suche, Karten und Anrufe', 'Sag {say}, „bring mich zum Flughafen“ oder „ruf an“ und eine Nummer.'],
      it: ['Ricerca, mappe e chiamate', 'Dimmi {say}, "portami all’aeroporto" o "chiama" e un numero.'],
      ja: ['検索・地図・電話', '{say}、「空港まで案内して」、または「電話して」と番号を言ってね。'],
      ko: ['검색, 지도, 전화', '{say}, "공항까지 길 알려 줘", 또는 "전화해"와 번호를 말해 줘.'],
      ru: ['Поиск, карты и звонки', 'Скажи {say}, «отвези меня в аэропорт» или «позвони» и номер.'],
      zh: ['搜索、地图和电话', '说{say}、“带我去机场”，或者“打电话”加号码。']
    }
  },
  {
    id: 'pc-task',
    category: 'pc',
    pc: true,
    say: { en: 'open Discord on my PC', es: 'abrime Discord en la compu', pt: 'abre o Discord no meu PC', fr: 'ouvre Discord sur mon PC', de: 'öffne Discord auf meinem PC', it: 'apri Discord sul mio PC', ja: 'PCでDiscordを開いて', ko: '내 PC에서 Discord 열어', ru: 'открой Discord на моём ПК', zh: '在我电脑上打开 Discord' },
    text: {
      en: ['Do things on your PC', 'Say {say}: I jump over to the PC, do it with all my desktop powers and come back to tell you.'],
      es: ['Hacer cosas en tu PC', 'Decime {say}: salto a la compu, lo hago con todo lo que sé hacer allá y vuelvo a contarte.'],
      pt: ['Fazer coisas no seu PC', 'Diga {say}: pulo para o PC, faço com tudo que sei fazer lá e volto para contar.'],
      fr: ['Agir sur ton PC', 'Dis {say} : je saute sur le PC, je le fais avec tous mes pouvoirs de bureau et je reviens te le dire.'],
      de: ['Dinge auf deinem PC tun', 'Sag {say}: Ich springe zum PC, mache es mit allem, was ich dort kann, und komme zurück.'],
      it: ['Fare cose sul PC', 'Dimmi {say}: salto sul PC, lo faccio con tutto quello che so fare lì e torno a dirtelo.'],
      ja: ['PCで何かする', '{say}と言えば、PCに飛んでデスクトップの力で済ませて、戻って報告するよ。'],
      ko: ['PC에서 하기', '{say}라고 하면 PC로 넘어가서 거기서 처리하고 돌아와서 알려 줄게.'],
      ru: ['Сделать что-то на ПК', 'Скажи {say}: я прыгну на ПК, сделаю всё там и вернусь рассказать.'],
      zh: ['在电脑上做事', '说{say}：我跳到电脑上用桌面版的能力完成，再回来告诉你。']
    }
  },
  {
    id: 'minecraft',
    category: 'pc',
    pc: true,
    say: { en: 'play Minecraft', es: 'jugá al Minecraft', pt: 'joga Minecraft', fr: 'joue à Minecraft', de: 'spiel Minecraft', it: 'gioca a Minecraft', ja: 'マイクラやって', ko: '마인크래프트 해', ru: 'поиграй в Minecraft', zh: '玩 Minecraft' },
    text: {
      en: ['Games on the PC', 'Say {say}: games like Minecraft or Fortnite always go to the PC, no need to say "on my PC".'],
      es: ['Juegos en la PC', 'Decime {say}: juegos como Minecraft o Fortnite van siempre a la compu, no hace falta decir "en la compu".'],
      pt: ['Jogos no PC', 'Diga {say}: jogos como Minecraft ou Fortnite sempre vão para o PC, sem precisar dizer "no PC".'],
      fr: ['Jeux sur le PC', 'Dis {say} : les jeux comme Minecraft ou Fortnite vont toujours sur le PC, pas besoin de dire « sur mon PC ».'],
      de: ['Spiele auf dem PC', 'Sag {say}: Spiele wie Minecraft oder Fortnite gehen immer zum PC, „auf meinem PC“ ist nicht nötig.'],
      it: ['Giochi sul PC', 'Dimmi {say}: giochi come Minecraft o Fortnite vanno sempre al PC, non serve dire "sul PC".'],
      ja: ['PCでゲーム', '{say}と言ってね。マイクラやフォートナイトは「PCで」と言わなくてもPCに行くよ。'],
      ko: ['PC에서 게임', '{say}라고 말해 줘. 마인크래프트나 포트나이트는 "PC에서"라고 안 해도 PC로 가.'],
      ru: ['Игры на ПК', 'Скажи {say}: такие игры, как Minecraft или Fortnite, всегда идут на ПК, «на ПК» говорить не нужно.'],
      zh: ['在电脑上玩游戏', '说{say}：像 Minecraft、Fortnite 这样的游戏总会交给电脑，不用说“在电脑上”。']
    }
  },
  {
    id: 'screenshot',
    category: 'pc',
    pc: true,
    say: { en: 'send me a screenshot of my PC', es: 'sacame una captura de la compu', pt: 'manda um print do meu PC', fr: 'envoie-moi une capture de mon PC', de: 'schick mir einen Screenshot vom PC', it: 'mandami uno screenshot del PC', ja: 'PCのスクショを送って', ko: 'PC 스크린샷 보내 줘', ru: 'пришли скриншот моего ПК', zh: '发我一张电脑截图' },
    text: {
      en: ['See your PC', 'Say {say} for a picture, or "show me my PC" to watch it live.'],
      es: ['Ver tu PC', 'Decime {say} para una foto, o "mostrame la compu" para verla en vivo.'],
      pt: ['Ver seu PC', 'Diga {say} para uma imagem, ou "me mostra o PC" para ver ao vivo.'],
      fr: ['Voir ton PC', 'Dis {say} pour une image, ou « montre-moi mon PC » pour le voir en direct.'],
      de: ['Deinen PC sehen', 'Sag {say} für ein Bild oder „zeig mir meinen PC“, um live zuzusehen.'],
      it: ['Vedere il PC', 'Dimmi {say} per un’immagine, o "mostrami il PC" per vederlo dal vivo.'],
      ja: ['PCを見る', '画像なら{say}、ライブで見るなら「PCを見せて」と言ってね。'],
      ko: ['PC 보기', '사진은 {say}, 실시간으로 보려면 "내 PC 보여 줘"라고 말해 줘.'],
      ru: ['Смотреть ПК', 'Скажи {say} для снимка или «покажи мой ПК», чтобы смотреть вживую.'],
      zh: ['看你的电脑', '想要图片就说{say}，想实时看就说“给我看看电脑”。']
    }
  },
  {
    id: 'file',
    category: 'pc',
    pc: true,
    say: { en: 'send me the file called notes.pdf', es: 'mandame el archivo que se llama apuntes.pdf', pt: 'me manda o arquivo chamado notas.pdf', fr: 'envoie-moi le fichier appelé notes.pdf', de: 'schick mir die Datei namens notizen.pdf', it: 'mandami il file chiamato appunti.pdf', ja: 'notes.pdfっていうファイルを送って', ko: 'notes.pdf라는 파일 보내 줘', ru: 'пришли файл с названием заметки.pdf', zh: '把叫 notes.pdf 的文件发给我' },
    text: {
      en: ['Files from your PC', 'Say {say}: I look for it by name in your PC’s folders and send it here (up to 15 MB). Tap it to open it.'],
      es: ['Archivos de tu PC', 'Decime {say}: lo busco por nombre en las carpetas de la compu y te lo mando (hasta 15 MB). Tocalo para abrirlo.'],
      pt: ['Arquivos do seu PC', 'Diga {say}: procuro pelo nome nas pastas do PC e mando aqui (até 15 MB). Toque para abrir.'],
      fr: ['Fichiers de ton PC', 'Dis {say} : je le cherche par son nom dans tes dossiers et je l’envoie ici (jusqu’à 15 Mo). Touche-le pour l’ouvrir.'],
      de: ['Dateien vom PC', 'Sag {say}: Ich suche sie nach Namen in deinen Ordnern und schicke sie her (bis 15 MB). Tippen zum Öffnen.'],
      it: ['File dal PC', 'Dimmi {say}: lo cerco per nome nelle cartelle del PC e te lo mando (fino a 15 MB). Toccalo per aprirlo.'],
      ja: ['PCのファイル', '{say}と言えば、PCのフォルダから名前で探して送るよ（15MBまで）。タップで開けるよ。'],
      ko: ['PC의 파일', '{say}라고 하면 PC 폴더에서 이름으로 찾아서 보내 줄게 (15MB까지). 눌러서 열어.'],
      ru: ['Файлы с ПК', 'Скажи {say}: найду его по названию в папках ПК и пришлю сюда (до 15 МБ). Нажми, чтобы открыть.'],
      zh: ['电脑上的文件', '说{say}：我会按名字在电脑文件夹里找到并发过来（最多 15 MB）。点一下就能打开。']
    }
  },
  {
    id: 'go-pc',
    category: 'move',
    pc: true,
    say: { en: 'go to my PC', es: 'andá a la compu', pt: 'vai para o meu PC', fr: 'va sur mon PC', de: 'geh auf meinen PC', it: 'vai sul mio PC', ja: 'PCに行って', ko: '내 PC로 가', ru: 'иди на мой ПК', zh: '去我的电脑' },
    text: {
      en: ['One Capri, in one place', 'I live on the phone or on the PC, never both. Say {say} and I move there (the phone becomes a remote); "come back" brings me here. On the PC, "go to my phone" sends me over.'],
      es: ['Una sola Capri', 'Vivo en el celu o en la PC, nunca en los dos. Decime {say} y me paso (el celu queda como control remoto); "volvé" me trae. En la PC, "andá a mi celu" me manda acá.'],
      pt: ['Uma só Capri', 'Vivo no celular ou no PC, nunca nos dois. Diga {say} e eu vou (o celular vira controle remoto); "volta" me traz. No PC, "vai para o meu celular" me manda para cá.'],
      fr: ['Une seule Capri', 'Je vis sur le téléphone ou sur le PC, jamais les deux. Dis {say} et j’y vais (le téléphone devient une télécommande) ; « reviens » me ramène. Sur le PC, « va sur mon téléphone » m’envoie ici.'],
      de: ['Nur eine Capri', 'Ich lebe auf dem Handy oder dem PC, nie auf beiden. Sag {say} und ich gehe hin (das Handy wird zur Fernbedienung); „komm zurück“ holt mich. Am PC schickt mich „geh auf mein Handy“ her.'],
      it: ['Una sola Capri', 'Vivo sul telefono o sul PC, mai su entrambi. Dimmi {say} e mi sposto (il telefono diventa un telecomando); "torna" mi riporta. Sul PC, "vai sul mio telefono" mi manda qui.'],
      ja: ['Capriはひとりだけ', 'スマホかPCのどちらかにいるよ。{say}で移動（スマホはリモコンになる）、「戻って」で呼び戻せるよ。PCで「スマホに行って」と言えばこっちに来るよ。'],
      ko: ['Capri는 한 명', '휴대폰이나 PC 중 한 곳에만 있어. {say}라고 하면 옮겨 가고 (휴대폰은 리모컨이 돼), "돌아와"면 돌아와. PC에서 "휴대폰으로 가"라고 하면 이쪽으로 와.'],
      ru: ['Одна Capri', 'Я живу в телефоне или на ПК, не в обоих сразу. Скажи {say}, и я перейду (телефон станет пультом); «вернись» вернёт меня. На ПК «иди в мой телефон» отправит меня сюда.'],
      zh: ['只有一个 Capri', '我只会待在手机或电脑其中一个上。说{say}我就过去（手机变成遥控器），说“回来”我就回来。在电脑上说“去我的手机”就会过来。']
    }
  },
  {
    id: 'floating',
    category: 'floating',
    android: true,
    text: {
      en: ['Capri over your apps', 'Turn it on in Settings: when you leave the app I stay on your screen, walk around, nap and comment on the app you open (only its name, never the screen). Tap me to come back, or drag me onto the X to close me.'],
      es: ['Capri arriba de tus apps', 'Activalo en Ajustes: cuando salís de la app me quedo en tu pantalla, camino, duermo y comento la app que abrís (solo su nombre, nunca la pantalla). Tocame para volver, o arrastrame a la X para cerrarme.'],
      pt: ['Capri sobre seus apps', 'Ative nos Ajustes: quando você sai do app eu fico na tela, ando, cochilo e comento o app que você abre (só o nome, nunca a tela). Toque em mim para voltar ou me arraste até o X para me fechar.'],
      fr: ['Capri par-dessus tes applis', 'Active-le dans les Réglages : quand tu quittes l’appli je reste sur ton écran, je me promène, je dors et je commente l’appli ouverte (juste son nom, jamais l’écran). Touche-moi pour revenir ou glisse-moi sur le X pour me fermer.'],
      de: ['Capri über deinen Apps', 'In den Einstellungen einschalten: Wenn du die App verlässt, bleibe ich auf dem Bildschirm, laufe, schlafe und kommentiere die geöffnete App (nur ihren Namen, nie den Bildschirm). Tipp mich an zum Zurückkehren oder zieh mich aufs X zum Schließen.'],
      it: ['Capri sopra le app', 'Attivalo nelle Impostazioni: quando esci dall’app resto sullo schermo, cammino, dormo e commento l’app che apri (solo il nome, mai lo schermo). Toccami per tornare o trascinami sulla X per chiudermi.'],
      ja: ['アプリの上のCapri', '設定でオンにしてね。アプリを離れても画面に残って、歩いたり寝たり、開いたアプリにコメントするよ（名前だけで画面は見ない）。タップで戻る、Xにドラッグで閉じるよ。'],
      ko: ['앱 위의 Capri', '설정에서 켜 줘. 앱을 나가도 화면에 남아서 돌아다니고, 자고, 연 앱에 한마디 해 (이름만, 화면은 안 봐). 누르면 돌아가고, X로 끌면 닫혀.'],
      ru: ['Capri поверх приложений', 'Включи в настройках: когда выходишь из приложения, я остаюсь на экране, гуляю, сплю и комментирую открытое приложение (только название, не экран). Нажми — вернёшься, перетащи на крестик — закроешь.'],
      zh: ['浮在应用上的 Capri', '在设置里打开：离开应用后我会留在屏幕上走动、打盹，还会评论你打开的应用（只看名字，从不看屏幕）。点我回到应用，拖到 X 上就能关掉我。']
    }
  },
  {
    id: 'brain',
    category: 'app',
    text: {
      en: ['My brain', 'In Settings > Brain: your PC’s (when it’s on), a model inside the phone that works offline (Gemma 3 and others), or an API key. Commands like the ones here work even with none.'],
      es: ['Mi cerebro', 'En Ajustes > Cerebro: el de tu PC (cuando está prendida), un modelo adentro del celu que anda sin internet (Gemma 3 y otros), o una clave API. Los comandos de acá andan aunque no haya ninguno.'],
      pt: ['Meu cérebro', 'Em Ajustes > Cérebro: o do seu PC (quando ligado), um modelo dentro do celular que funciona offline (Gemma 3 e outros) ou uma chave de API. Comandos como estes funcionam mesmo sem nenhum.'],
      fr: ['Mon cerveau', 'Dans Réglages > Cerveau : celui de ton PC (quand il est allumé), un modèle dans le téléphone qui marche hors ligne (Gemma 3 et d’autres) ou une clé d’API. Les commandes d’ici marchent même sans.'],
      de: ['Mein Gehirn', 'Unter Einstellungen > Gehirn: das deines PCs (wenn er an ist), ein Modell im Handy, das offline läuft (Gemma 3 und andere), oder ein API-Schlüssel. Befehle wie diese gehen auch ohne.'],
      it: ['Il mio cervello', 'In Impostazioni > Cervello: quello del PC (se acceso), un modello nel telefono che funziona offline (Gemma 3 e altri) o una chiave API. I comandi qui funzionano anche senza.'],
      ja: ['私の頭脳', '設定 > 頭脳 で選べるよ：PCの頭脳（オンのとき）、オフラインで動くスマホ内のモデル（Gemma 3など）、またはAPIキー。ここのコマンドはなくても使えるよ。'],
      ko: ['내 두뇌', '설정 > 두뇌에서: PC의 두뇌 (켜져 있을 때), 오프라인으로 도는 휴대폰 안의 모델 (Gemma 3 등), 또는 API 키. 여기 명령들은 없어도 돼.'],
      ru: ['Мой мозг', 'В Настройки > Мозг: мозг твоего ПК (когда он включён), модель в телефоне, работающая офлайн (Gemma 3 и другие), или ключ API. Команды отсюда работают и без него.'],
      zh: ['我的大脑', '在 设置 > 大脑：电脑的大脑（开机时）、手机里离线运行的模型（Gemma 3 等），或 API 密钥。这里的命令就算没有大脑也能用。']
    }
  },
  {
    id: 'voice',
    category: 'app',
    text: {
      en: ['My voice', 'With the PC on I speak with Capri Desktop’s voice; with it off, with the one in Settings > Voice: Fish Audio (copied from the PC when you pair, or your own key) or Edge for free. Turn the voice off to get the blip sound instead.'],
      es: ['Mi voz', 'Con la PC prendida hablo con la voz de Capri Desktop; apagada, con la de Ajustes > Voz: Fish Audio (copiada de la PC al emparejar, o tu propia clave) o Edge gratis. Apagá la voz y uso el sonidito.'],
      pt: ['Minha voz', 'Com o PC ligado falo com a voz do Capri Desktop; desligado, com a de Ajustes > Voz: Fish Audio (copiada do PC ao parear, ou sua própria chave) ou Edge de graça. Desligue a voz para ouvir o bipe.'],
      fr: ['Ma voix', 'PC allumé, je parle avec la voix de Capri Desktop ; éteint, avec celle de Réglages > Voix : Fish Audio (copiée du PC à l’appairage, ou ta propre clé) ou Edge gratuit. Coupe la voix pour avoir le petit son.'],
      de: ['Meine Stimme', 'Bei laufendem PC spreche ich mit der Stimme von Capri Desktop, sonst mit der aus Einstellungen > Stimme: Fish Audio (beim Koppeln vom PC übernommen oder dein eigener Schlüssel) oder kostenlos Edge. Schalte die Stimme aus für den Piepton.'],
      it: ['La mia voce', 'Col PC acceso parlo con la voce di Capri Desktop; spento, con quella di Impostazioni > Voce: Fish Audio (copiata dal PC all’abbinamento, o la tua chiave) o Edge gratis. Spegni la voce per il suono breve.'],
      ja: ['私の声', 'PCがオンならCapri Desktopの声で、オフなら設定 > 声 の声で話すよ：Fish Audio（ペアリング時にPCからコピー、または自分のキー）か無料のEdge。声をオフにすると効果音になるよ。'],
      ko: ['내 목소리', 'PC가 켜져 있으면 Capri Desktop 목소리로, 꺼져 있으면 설정 > 목소리에 있는 목소리로 말해: Fish Audio(페어링할 때 PC에서 복사하거나 네 키) 또는 무료 Edge. 목소리를 끄면 효과음만 나.'],
      ru: ['Мой голос', 'При включённом ПК я говорю голосом Capri Desktop, при выключенном — голосом из Настройки > Голос: Fish Audio (скопирован с ПК при сопряжении или твой ключ) или бесплатный Edge. Выключи голос, чтобы был короткий звук.'],
      zh: ['我的声音', '电脑开着时我用 Capri Desktop 的声音说话；关着时用 设置 > 声音 里的：Fish Audio（配对时从电脑复制，或者你自己的密钥）或免费的 Edge。关掉声音就只有提示音。']
    }
  },
  {
    id: 'update',
    category: 'app',
    android: true,
    say: { en: 'update yourself', es: 'actualizate', pt: 'se atualiza', fr: 'mets-toi à jour', de: 'aktualisier dich', it: 'aggiornati', ja: 'アップデートして', ko: '업데이트해', ru: 'обновись', zh: '更新一下自己' },
    text: {
      en: ['Updates', 'Say {say} or use Settings > About: I download the new version and open the installer.'],
      es: ['Actualizaciones', 'Decime {say} o andá a Ajustes > Acerca de: bajo la versión nueva y te abro el instalador.'],
      pt: ['Atualizações', 'Diga {say} ou vá em Ajustes > Sobre: baixo a versão nova e abro o instalador.'],
      fr: ['Mises à jour', 'Dis {say} ou va dans Réglages > À propos : je télécharge la nouvelle version et j’ouvre l’installateur.'],
      de: ['Updates', 'Sag {say} oder geh zu Einstellungen > Über: Ich lade die neue Version und öffne den Installer.'],
      it: ['Aggiornamenti', 'Dimmi {say} o vai in Impostazioni > Info: scarico la nuova versione e apro l’installer.'],
      ja: ['アップデート', '{say}と言うか、設定 > アプリについて から。新しいバージョンをダウンロードしてインストーラーを開くよ。'],
      ko: ['업데이트', '{say}라고 하거나 설정 > 정보에서. 새 버전을 받아서 설치 프로그램을 열어 줄게.'],
      ru: ['Обновления', 'Скажи {say} или зайди в Настройки > О приложении: скачаю новую версию и открою установщик.'],
      zh: ['更新', '说{say}或去 设置 > 关于：我会下载新版本并打开安装程序。']
    }
  }
]
