import { prisma } from './lib/prisma.js';

type Lang = 'EN' | 'KI' | 'FR';
type Tri = { lang: Lang; title: string; summary: string };
type BlockContent = { lang: Lang; heading: string; body: string };

interface LessonDef {
  slug: string;
  order: number;
  category: string;
  titles: Tri[];
  blocks: BlockContent[][];
  quizKeywords: string[];
}

/**
 * Seven trilingual lessons built on the road-circulation rules published in the
 * Official Gazette (ministerial order), plus the "road-law" course that groups
 * them. Quiz questions are pulled from the shared bank at seed time, so the
 * seed stays valid after an import.
 */
const LESSONS: LessonDef[] = [
  {
    slug: 'gazette-speed-limits',
    order: 1,
    category: 'Gazette',
    quizKeywords: ['speed', 'distance'],
    titles: [
      {
        lang: 'EN',
        title: 'Speed limits and safe distance',
        summary: 'The legal maximums in Rwanda and the space you must keep between vehicles.',
      },
      {
        lang: 'KI',
        title: 'Ihinda ryihariye n\'umwanya hagati y\'imodoka',
        summary: 'Ihinda ryemewe muri Rwanda n\'umwanya ugomba gufata hagati y\'imodoka.',
      },
      {
        lang: 'FR',
        title: 'Limites de vitesse et distance de sécurité',
        summary: 'Les maximums légaux au Rwanda et l\'espace à laisser entre les véhicules.',
      },
    ],
    blocks: [
      [
        {
          lang: 'EN',
          heading: 'The law sets the maximum, the road sets the real speed',
          body: 'The road circulation rules fix a maximum speed for each kind of place: about 30 km/h in residential zones, 40 km/h in towns, 60 km/h on ordinary roads and up to 80 km/h on the fast roads, unless a sign or a traffic officer orders a lower figure.\nA limit is a maximum, not a target. In rain, at night, in a market or near a school you must be slower than the sign says, because the stopping distance grows with every kilometre per hour.',
        },
        {
          lang: 'KI',
          heading: 'Amategeko yemeza ihinda ryihariye, umuhanda niwo ushyiraho',
          body: 'Amategeko y\'ukoreshwa ry\'umuhanda ashyira ihinda ryihariye ku buryo bugaragara: 30 km/h mu mudugudu wo guhuguza, 40 km/h mu mujyi, 60 km/h ku muhanda usanzwe n\'80 km/h ku muhanda uhari, uretse iyo ibimenyetso cyangwa umujyanama w\'ihinda yabuza.\nIhinda ryanditswe ni ryihariye, si rw\'igenzo. Mu mvura, n\'ijoro, mu carrefour cyangwa hafi y\'ishuri bigomba kugenda gato, kuko iherekezo rya mbere rirengera iyo ihinda rikomeye.',
        },
        {
          lang: 'FR',
          heading: 'La loi fixe le maximum, la route impose la vitesse réelle',
          body: 'Le code de la circulation fixe une vitesse maximale selon le lieu : environs de 30 km/h en zone résidentielle, 40 km/h en ville, 60 km/h sur les routes ordinaires et jusqu\'à 80 km/h sur les routes rapides, sauf panneau ou agent imposant une valeur inférieure.\nUne limite est un maximum, pas un objectif. Sous la pluie, de nuit, dans un marché ou près d\'une école, roulez lentement : la distance de freinage augmente avec chaque kilomètre par heure.',
        },
      ],
      [
        {
          lang: 'EN',
          heading: 'Keeping a safe distance',
          body: 'Braking distance grows very fast with speed, and becomes much longer on a wet, dusty or sandy surface.\nKeep at least a two-second gap from the vehicle in front; double it in rain or fog, and never cut back into the lane so close that the driver behind has to brake hard.\nWhen you queue at a junction, keep the pedestrian crossing and the junction box clear so others can still pass.',
        },
        {
          lang: 'KI',
          heading: 'Kubaka umwanya wihariye',
          body: 'Iherekezo ry\'igihinduka rirengera vuba iyo ihinda rikomeye, kandi rirengera cyane ku mpande y\'amazi cyangwa isand.\nFata umwanya wa mirondoko ibiri mu mazuza w\'imodoka imbere yawe; wongeraho undi iyo ni umvura cyangwa ikira, kandi ntuzongere ushinge mu muryo wawe uhishe imodoka ya nyuma.\nIyo uherekeje ku ihuriro, siho uzorora umwanya w\'abanzi n\'ihuriro, kugira ngo n\'abandi bashobore kupita.',
        },
        {
          lang: 'FR',
          heading: 'Garder une distance de sécurité',
          body: 'La distance de freinage augmente très vite avec la vitesse et devient beaucoup plus longue sur une chaussée mouillée, poussiéreuse ou sablonneuse.\nGardez au moins deux secondes d\'écart avec le véhicule devant vous ; doublez cet écart sous la pluie ou dans le brouillard, et ne vous réinsérez jamais si près que le conducteur derrière doive freiner brutalement.\nDans la file d\'attente d\'un carrefour, gardez libre le passage piéton et le croisement, pour que les autres puissent encore circuler.',
        },
      ],
    ],
  },
  {
    slug: 'gazette-overtaking',
    order: 2,
    category: 'Gazette',
    quizKeywords: ['overtak'],
    titles: [
      {
        lang: 'EN',
        title: 'Overtaking rules',
        summary: 'When a pass is legal, on which side, and the cases where it is forbidden.',
      },
      {
        lang: 'KI',
        title: 'Amategeko yo gucamuka',
        summary: 'Ryo gucamuka ryemewe ri gufata iki, n\'ibyo bibujijwe.',
      },
      {
        lang: 'FR',
        title: 'Les règles du dépassement',
        summary: 'Quand doubler est légal, par quel côté, et les cas où c\'est interdit.',
      },
    ],
    blocks: [
      [
        {
          lang: 'EN',
          heading: 'Do it on the left, and only when you can see',
          body: 'Traffic keeps to the right, so you overtake on the left, after checking the mirrors and the blind spot.\nNever overtake on a bend, at a junction, on a level crossing, on a pedestrian crossing, or where a sign forbids it — and never if the vehicle ahead has already started to pass another one.\nIf the road is narrow and you cannot return to your lane safely, give up the manoeuvre and wait for a straight, clear section.',
        },
        {
          lang: 'KI',
          heading: 'Dukora iwumoso, gusa iyo bigaragara',
          body: 'Imodoka zigiye iburyo, numwe gucamuka iwumoso, nyuma yo kureba kamere n\'ahantu ha kamere butaboneka.\nNtuzacame ku ndwa, ku ihuriro, ku kiraro, ku kanssi y\'abanzi cyangwa aho ibimenyetso byabuza — kandi ntuzacame iyo imodoka imbere yawe yamaze gucamuka iyindi.\nIyo umuhanda uri gato kandi utagereye umuryo wawe neza, seka igikoresho noneho umenye aho mwenda gucamuka.',
        },
        {
          lang: 'FR',
          heading: 'À gauche, et seulement si la voie est dégagée',
          body: 'La circulation se fait à droite : on dépasse donc par la gauche, après avoir vérifié les rétroviseurs et les angles morts.\nNe dépassez jamais dans un virage, à un carrefour, à un passage à niveau, sur un passage piéton ou là où un panneau l\'interdit — ni si le véhicule devant vous double déjà un autre.\nSi la chaussée est étroite et que vous ne pouvez pas revenir en sécurité dans votre voie, renoncez à la manœuvre et attendez une section droite et dégagée.',
        },
      ],
      [
        {
          lang: 'EN',
          heading: 'The cases the law refuses',
          body: 'The rule text forbids overtaking where visibility is limited, when approaching a pedestrian crossing, and when the driver ahead signals that he is himself overtaking or turning left.\nA two-wheeled vehicle may be passed on either side, but only while keeping a wide clearance — a cyclist or a motorcyclist can swerve suddenly.\nOn a hill climb or in a bend, stay behind until you can see the road again; a vehicle coming the other way leaves no room for a mistake.',
        },
        {
          lang: 'KI',
          heading: 'Ibyo amategeko byibasira',
          body: 'Amategeko buza gucamuka aho ubona buke, iyo ugera ku kanssi y\'abanzi, n\'iyo umuntu imbere yawe yagaragaje ko agiye gucamuka cyangwa gukata ibumoso.\nImodoka z\'agasongero kabiri zashobora gupimwa ku buryo bubiri, gusa maze ufata umwanya uhagije — umushinyanya cyangwa umupaka arasohoka.\nKwijyira mpinga no ku ndwa: teka inyuma kugeza ubona umuhanda, kuko imodoka iva ikindi gihe idafite mw\'ihinduka.',
        },
        {
          lang: 'FR',
          heading: 'Les cas que la loi refuse',
          body: 'Le texte interdit de doubler là où la visibilité est réduite, avant un passage piéton, et quand le conducteur devant signale qu\'il double ou tourne à gauche.\nDeux-roues se dépasse de chaque côté, mais en gardant un large espace : cycliste ou motocycliste peuvent changer de trajectoire.\nEn côte ou dans un virage, restez derrière jusqu\'à revoir la route : un véhicule venant en sens inverse ne laisse aucune place à l\'erreur.',
        },
      ],
    ],
  },
  {
    slug: 'gazette-parking-stopping',
    order: 3,
    category: 'Gazette',
    quizKeywords: ['park', 'stop'],
    titles: [
      {
        lang: 'EN',
        title: 'Parking and stopping',
        summary: 'The difference between a stop and a parking, and the places where both are forbidden.',
      },
      {
        lang: 'KI',
        title: 'Gupaka n\'guhagarika imodoka',
        summary: 'Amfaranye hagati yo guhagarika n\'gupaka, n\'ahantu hose bibujijwe.',
      },
      {
        lang: 'FR',
        title: 'Stationnement et arrêt',
        summary: 'La différence entre l\'arrêt et le stationnement, et les lieux où c\'est interdit.',
      },
    ],
    blocks: [
      [
        {
          lang: 'EN',
          heading: 'A stop and a parking are not the same thing',
          body: 'Stopping is a short halt with the driver staying at the wheel, long enough to let a passenger out. Parking means leaving the vehicle, or staying longer than the time needed to load or unload.\nBoth are done on the right-hand side, in the direction of traffic, with the indicator on, and without blocking another vehicle, a crossing or a gate.\nOnce you are parked, switch off the hazard lights: they warn others, they do not allow you to stop anywhere.',
        },
        {
          lang: 'KI',
          heading: 'Guhagarika n\'gupaka ni ibintu bitandukanye',
          body: 'Guhagarika ni gusimbuza gato, umuntu w\'umuvandimo arahagaze mu modoka, igihe gishobora kuba gito. Gupaka ni guhagarika imodoka umunsi wose cyangwa igihe kirengire.\nByombi bigororwa iwuryo, mu muryo w\'ihinda, wemera impeta y\'ihinda, kandi utareretsa iyindi modoka, kanssi cyangwa umuryango.\nIyo amaze gupakwa, kuraho \"flash\": biweretse abandi, biguma ntiboruhushya guhagarika aho bhariya.',
        },
        {
          lang: 'FR',
          heading: 'Un arrêt et un stationnement ne sont pas la même chose',
          body: 'L\'arrêt est une halte brève, le conducteur restant au volant, le temps juste de laisser descendre un passager. Le stationnement consiste à quitter le véhicule ou à rester plus longtemps qu\'il n\'en faut pour charger ou décharger.\nLes deux se font à droite, dans le sens de la circulation, clignotant allumé, sans bloquer un autre véhicule, un passage ou une porte.\nUne fois garé, éteignez le warning : il avertit les autres, il n\'autorise pas à s\'arrêter n\'importe où.',
        },
      ],
      [
        {
          lang: 'EN',
          heading: 'Places where both are forbidden',
          body: 'No stopping or parking on a pedestrian crossing, in front of a gate that is in use, on a bend or a hill where you cannot be seen, on a zebra crossing, double parking, or on the carriageway outside the marked places.\nNever stop on a motorway lane or in a tunnel; in an emergency use the hard shoulder, the hazard lights and the warning triangle.\nBefore opening the door on the traffic side, check the mirrors and the blind spot — a cyclist passes exactly there.',
        },
        {
          lang: 'KI',
          heading: 'Ahantu hose bibujijwe',
          body: 'Ntibihagarikwa ku kanssi y\'abanzi, hanze y\'umuryango ukorwa, ku ndwa cyangwa mpinga aho utaboneka, ku isango ry\'abanzi, hakurya imodoka indi, cyangwa hanze y\'aho imirongo yanditse.\nNtuhagarire ku muryo wa burayi cyangwa mu tunnel; mu gihe cy\'ihungabana, jya ku mpandakazi, ushyire \"flash\" noneho ikimenyeto cy\'igihombo.\nMbere yo gufungura icyapa hafi y\'ihinda, reba kamere n\'ahantu ha kamere butaboneka — umushinyanya ajya mu ngirakamaro.',
        },
        {
          lang: 'FR',
          heading: 'Les lieux où c\'est interdit',
          body: 'Stationnement et arrêt interdits sur un passage piéton, devant une porte en service, dans un virage ou une côte d\'où l\'on n\'est pas vu, sur une bande de zèbre, en double file, ou hors des emplacements marqués.\nNe vous arrêtez jamais sur une voie d\'autoroute ni dans un tunnel ; en cas d\'urgence, utilisez la bande d\'arrêt d\'urgence, le warning et le triangle de signalisation.\nAvant d\'ouvrir la porte côté circulation, vérifiez rétroviseurs et angles morts : un cycliste passe exactement là.',
        },
      ],
    ],
  },
  {
    slug: 'gazette-right-of-way',
    order: 4,
    category: 'Gazette',
    quizKeywords: ['priority', 'give way', 'junction', 'roundabout', 'right hand'],
    titles: [
      {
        lang: 'EN',
        title: 'Right of way at junctions',
        summary: 'Who goes first at a crossroads, a roundabout or a crossing.',
      },
      {
        lang: 'KI',
        title: 'Uburenganzira ku bihimbano',
        summary: 'Ni uwusa mbere ku ihuriro, ku ruziga cyangwa ku kanssi y\'abanzi.',
      },
      {
        lang: 'FR',
        title: 'La priorité aux carrefours',
        summary: 'Qui passe en premier au carrefour, au rond-point ou au passage piéton.',
      },
    ],
    blocks: [
      [
        {
          lang: 'EN',
          heading: 'Unmarked crossroads: give way to the right',
          body: 'Where no sign, no light and no officer regulates the crossing, the vehicle coming from your right has priority — the rule every driver is expected to know by heart.\nAt a roundabout, the vehicles already circulating in the circle go first; use the indicator before leaving the roundabout.\nWhere signs give priority to the main road, the vehicle coming from a side road must slow down and yield.',
        },
        {
          lang: 'KI',
          heading: 'Ihuriro ridafite ibimenyetso: tubyira iburyo',
          body: 'Aho hakubaye nta kimenyetso, nta rumuri nta mujyanama, imodoka ikraye iburyo niyo igenda imbere — niyo mategeko buri wese agomba kumenya.\nKu ruziga, imodoka imaze kuruhuka niyo igenda mbere; shyiraho iburyo mbere yo kuvanamo.\nIyo ibimenyetso bigaragaza ko umuhanda nk\'ubwo uboneye, imodoka ikkraye ihuriro igomba kugenda gato noneho ihore.',
        },
        {
          lang: 'FR',
          heading: 'Carrefour sans signalisation : priorité à droite',
          body: 'Sans panneau, sans feu ni agent pour régler le croisement, le véhicule venant de votre droite a la priorité : la règle que tout conducteur doit connaître par cœur.\nAu rond-point, les véhicules déjà engagés dans le rond-point passent en premier ; signalez avant de le quitter.\nLorsque le panneau donne la priorité à la route principale, le véhicule venant d\'une route latérale doit ralentir et céder le passage.',
        },
      ],
      [
        {
          lang: 'EN',
          heading: 'The users who need the road most',
          body: 'At a marked crossing, pedestrians already on the road have priority: slow down and stop if people are waiting to cross.\nAmbulances, fire engines, police vehicles and blood-transmission convoys showing their warning devices must be given way; never block a junction, even in a queue.\nHaving priority never removes the duty to drive carefully — proceed only when the road ahead is completely free.',
        },
        {
          lang: 'KI',
          heading: 'Abanyamuryango bakeneye umuhanda cyane',
          body: 'Ku kanssi y\'abanzi yanditswe, abanzi bari ku muhanda ni barushije: yeguka noneho bahagarara iyo baherekeje.\nAmbulance, imodoka z\'umwijima, za polisi n\'izina ibimenyetso bikora bigomba gupimwa; ntuzorore ihuriro, nubwo uri mu nzira.\nKuba uri imbere ntibukuraho uburyo bwo kwita: tega imbere iyo umuhanda uragaragara cyane.',
        },
        {
          lang: 'FR',
          heading: 'Les usagers qui ont le plus besoin de la route',
          body: 'Sur un passage balisé, les piétons déjà engagés ont la priorité : ralentissez et arrêtez-vous s\'ils attendent.\nAmbulances, pompiers, véhicules de police et convois de sang munis de leurs avertisseurs doivent être prioritaires ; ne bloquez jamais un carrefour, même dans la file.\nAvoir la priorité ne dispense pas de prudence : ne partez que si la voie est entièrement libre.',
        },
      ],
    ],
  },
  {
    slug: 'gazette-pedestrians',
    order: 5,
    category: 'Gazette',
    quizKeywords: ['pedestrian', 'crossing', 'zebra', 'cycl', 'bicycle', 'child'],
    titles: [
      {
        lang: 'EN',
        title: 'Pedestrians, cyclists and children',
        summary: 'Sharing the road with the users who have no metal around them.',
      },
      {
        lang: 'KI',
        title: 'Abanzi b\'umuhanda, abashinyanya n\'abana',
        summary: 'Kugabana umuhanda n\'abantu b\'ukuri n\'abana.',
      },
      {
        lang: 'FR',
        title: 'Piétons, cyclistes et enfants',
        summary: 'Partager la route avec les usagers qui n\'ont pas de carrosserie.',
      },
    ],
    blocks: [
      [
        {
          lang: 'EN',
          heading: 'They have no protection',
          body: 'Towns have pavements and cycle lanes, but on many roads people still walk on the edge of the carriageway, and children run out from between parked vehicles.\nSlow down when you pass pedestrians, cyclists, school children and animals, and leave at least a metre of space when a cycle is in front of you.\nNever park on a cycle lane or a pavement: that is exactly where a person is forced to walk in the road.',
        },
        {
          lang: 'KI',
          heading: 'Nta kinyurangingo barimo',
          body: 'Mu mujyi harimo intambwe n\'ihambi rya bishinyanya, gusa ku mujyi mwinshi abantu bagenda ku ntambwe y\'umuhanda, kandi abana basohoka hagati y\'imodoka ipakiwe.\nYeguka iyo ugera ku banzi, abashinyanya, abana bavuye isuri n\'ibihembo, noneho simsire umwanya w\'imitere iyihuti iyo umushinyanya ari imbere yawe.\nNtuzapake ku ihambi cyangwa ku ntambwe — aho niho banyeshuri bagendera mu muhanda.',
        },
        {
          lang: 'FR',
          heading: 'Ils n\'ont aucune protection',
          body: 'Les villes ont des trottoirs et des pistes cyclables, mais sur beaucoup de routes les gens marchent encore au bord de la chaussée, et les enfants sortent d\'entre les véhicules garés.\nRalentissez en croisant piétons, cyclistes, écoliers et animaux, et laissez au moins un mètre de passage quand un cycliste est devant vous.\nNe stationnez jamais sur une piste cyclable ou un trottoir : c\'est justement là que le piéton est forcé de marcher dans la route.',
        },
      ],
      [
        {
          lang: 'EN',
          heading: 'Where to cross',
          body: 'Cross at a marked crossing, or where you can see far in both directions, and make sure the drivers have seen you before you step out.\nAt night wear something bright or reflective: outside the lit areas a pedestrian in dark clothes is almost invisible.\nA driver who does not stop at a zebra crossing where people are waiting commits an offence — and the pedestrian always has the right to be there.',
        },
        {
          lang: 'KI',
          heading: 'Aho kupita',
          body: 'Pita ku kanssi y\'abanzi yanditswe, cyangwa aho ubona kure mu bihe byombi, noneho urebe ko abagenzi bakuze mbere yo kwinjira.\nN\'ijoro koambaza ikintu cyangubye cyangwa icyerekana urumuri — hanze y\'ahantu hakorwa urumuri, umuntu w\'umutsima ntibaboneka.\nUmuvandimo utahagarara ku kanssi y\'abanzi abantu bahari uyikora nta bushobozi — kandi umuntu ufite uburenganzira bwo kuba aho.',
        },
        {
          lang: 'FR',
          heading: 'Où traverser',
          body: 'Traversez sur un passage balisé, ou là où vous voyez loin dans les deux sens, et assurez-vous que les conducteurs vous ont vu avant d\'engager.\nLa nuit, portez un élément clair ou réfléchissant : hors des zones éclairées, un piéton sombre est quasi invisible.\nLe conducteur qui ne s\'arrête pas à un passage piéton balisé où des gens attendent commet une infraction — et le piéton a toujours le droit d\'être là.',
        },
      ],
    ],
  },
  {
    slug: 'gazette-signals-markings',
    order: 6,
    category: 'Gazette',
    quizKeywords: ['signal', 'sign'],
    titles: [
      {
        lang: 'EN',
        title: 'Lights, signals and road markings',
        summary: 'What the colours, the lines and the signs require from you.',
      },
      {
        lang: 'KI',
        title: 'Ibitumuri, ibimenyetso n\'umurongo w\'umuhanda',
        summary: 'Ibyo ibara, imirongo n\'ibimenyetso byerekana bisaba.',
      },
      {
        lang: 'FR',
        title: 'Feux, signaux et marquage',
        summary: 'Ce qu\'exigent les couleurs, les lignes et les panneaux.',
      },
    ],
    blocks: [
      [
        {
          lang: 'EN',
          heading: 'The colours of a light',
          body: 'Red means stop and stay still; amber means stop, unless you are so close that stopping would be dangerous; green means go, if the way ahead is clear.\nAn intermittent yellow light marks a danger ahead: move slowly and be ready to stop.\nThe signals of a traffic officer override the lights — a raised hand always means stop, whatever colour is showing.',
        },
        {
          lang: 'KI',
          heading: 'Ibara ry\'urumuri',
          body: 'Umutuku ni ukurima kandi wihagaze; umutweru ni ukurima, uretse iyo uri hafi kandi guhagarika bitera akaga; umuhoro ni ukomeza, iyo imbere yawe iragaragara.\nUrumuri rwa jye rweretse ni ugutera akaga: genda gato noneho uhagaze.\nIbyo umujyanama w\'ihinda byerekana ni byo banyurirwa n\'urumuri: igisubizo cyose ni ukurima, ubwo aho urumuri rwerekana.',
        },
        {
          lang: 'FR',
          heading: 'Les couleurs du feu',
          body: 'Rouge : s\'arrêter et rester immobile ; orange : s\'arrêter, sauf si le freinage serait dangereux ; vert : avancer si la voie est libre.\nUn feu jaune intermittent signale un danger plus loin : avancez lentement, prêt à vous arrêter.\nLes ordres d\'un agent priment sur les feux : main levée = arrêt, quelle que soit la couleur affichée.',
        },
      ],
      [
        {
          lang: 'EN',
          heading: 'The lines on the road',
          body: 'A continuous white line must not be crossed or straddled; a broken line may be crossed when the way ahead is free.\nStop lines, arrows and zebra stripes tell you where to stop, which lane to take and where people cross.\nDuring road works the temporary signs replace the usual markings — they are the instruction that applies, even if it looks different from what you learned.',
        },
        {
          lang: 'KI',
          heading: 'Imirongo iri ku muhanda',
          body: 'Umurongo umwe umweru utambitse ntugomba kupita utwara umwe; umurongo usanzwe usabwa gupima gusa wenyine n\'ibimenyetso.\nImirongo yo guhagarika, imyanya n\'isango ry\'abanzi ni yo igufasha kumenya aho guhagarika, umuryo wawe n\'aho bapita.\nIyo hakorwa ibikorwa, ibimenyetso by\'igice ni byo gukurikiza — kandi ni yo mategeko, nubwo bigaragara bitandukanye n\'ibyo wize.',
        },
        {
          lang: 'FR',
          heading: 'Les lignes de la chaussée',
          body: 'Une ligne blanche continue ne se franchit pas ni ne se chevauche ; une ligne discontinue peut être franchie si la voie est libre.\nLignes d\'arrêt, flèches et bandes de zèbre indiquent où s\'arrêter, quelle voie prendre et où traversent les piétons.\nEn cas de travaux, la signalisation temporaire remplace le marquage habituel : c\'est elle qui s\'applique, même si elle diffère de ce que vous avez appris.',
        },
      ],
    ],
  },
  {
    slug: 'gazette-night-fog',
    order: 7,
    category: 'Gazette',
    quizKeywords: ['fog', 'night', 'headlight', 'twilight', 'illuminat', 'not possible to see'],
    titles: [
      {
        lang: 'EN',
        title: 'Night, fog and poor visibility',
        summary: 'When your lights must be on, and which ones.',
      },
      {
        lang: 'KI',
        title: 'Ijoro, ikira n\'ubusa boni buke',
        summary: 'Ni ryari ripfa kugira ibitumuri, n\'ibikora.',
      },
      {
        lang: 'FR',
        title: 'La nuit, le brouillard et la visibilité',
        summary: 'Quand allumer les feux, et lesquels.',
      },
    ],
    blocks: [
      [
        {
          lang: 'EN',
          heading: 'Lights when you cannot see',
          body: 'At night, and from twilight to dawn, the dipped headlights must light the road for at least 100 metres in clear weather.\nIn fog, heavy rain or dust, use the low beam — the high beam reflects on the water drops and blinds the oncoming drivers — plus the fog lights if the vehicle has them.\nWhen you park at the roadside after sunset, show the position lights so that others can see the vehicle.',
        },
        {
          lang: 'KI',
          heading: 'Ibitumuri iyo utabona',
          body: 'N\'ijoro, n\'igihe cy\'ijoro rigiye n\'igitero, ibitumuri by\'imbere bigomba kubanga umuhanda metero 100 mu buryo busanzwe.\nMu ikira, mu mvura nyinshi cyangwa umwuka, koresha ibitumuri byo hasi — ibiri hejuru bicanira amazi noneho bibanira imodoka zikkraye.\nIyo wapakiwe ku muhanda imyaraba, shyiraho ibitumuri by\'ihafi kugira ngo abandi babone imodoka.',
        },
        {
          lang: 'FR',
          heading: 'Les feux quand on ne voit pas',
          body: 'La nuit, et du crépuscule à l\'aube, les feux de croisement doivent éclairer la route au moins 100 mètres par temps clair.\nDans le brouillard, la pluie forte ou la poussière, utilisez le feu de croisement — le feu de route rebondit sur les gouttes et aveugle les conducteurs venant en face — avec les feux anti-brouillard si le véhicule en est équipé.\nAprès le coucher du soleil, garé en bordure, allumez les feux de position pour que le véhicule soit visible.',
        },
      ],
      [
        {
          lang: 'EN',
          heading: 'Behaviour in poor visibility',
          body: 'Slow down early: on a wet road the braking distance is much longer, and a pedestrian may appear at the edge of the headlight beam.\nNever stop on the carriageway in fog; if it is unavoidable, move as far right as possible, use the hazard lights and the warning triangle, and get out on the side away from the traffic.\nCheck the tyres and every bulb before the journey — a single defective light is enough for a fine, and a blowout on a slippery road is much worse.',
        },
        {
          lang: 'KI',
          heading: 'Ibyo gukora iyo ubusa boni buke',
          body: 'Yeguka vuba: iyo umuhanda uri amazi, iherekezo ry\'igihinduka rirengera cyane, kandi umuntu ushobora kuboneka ku ncingo y\'ibitumuri.\nNtuhagarire ku muhanda mu ikira; niba byakeneye, jya iwuryo cyane, ushyire \"flash\" n\'ikimenyeto cy\'igihombo, noneho usoke mu ntambwe y\'iba girishana.\nReba amakanyo n\'ibitumuri mbere yo gutwaya; ikintu kimwe cyahagaritse ni cyo kenera ameza, kandi uretse igice ku mpande y\'amazi ni ikibazo.',
        },
        {
          lang: 'FR',
          heading: 'Conduite avec faible visibilité',
          body: 'Ralentissez tôt : sur chaussée mouillée la distance de freinage est beaucoup plus longue, et un piéton peut surgir à la lisière du faisceau.\nNe vous arrêtez jamais sur la chaussée dans le brouillard ; si c\'est indispensable, garez-vous le plus à droite possible, allumez le warning et posez le triangle, puis sortez côté hors circulation.\nContrôlez pneus et ampoules avant de partir : un seul feu défectueux suffit pour une amende, et un éclatement sur chaussée glissante est bien pire.',
        },
      ],
    ],
  },
];

const COURSE_CODE = 'road-law';

const COURSE_TITLES: Tri[] = [
  {
    lang: 'EN',
    title: 'Road Law (Gazette)',
    summary: 'The official road circulation rules, lesson by lesson.',
  },
  {
    lang: 'KI',
    title: 'Amategeko y\'umuhanda (Igazeti)',
    summary: 'Amategeko y\'ikoreshwa ry\'umuhanda, buri jyi akagati.',
  },
  {
    lang: 'FR',
    title: 'Droit de la route (Journal officiel)',
    summary: 'Les règles officielles de circulation, leçon par leçon.',
  },
];

interface BankQuestion {
  id: string;
  number: number;
  imagePath: string | null;
  text: string;
}

let bankCache: BankQuestion[] | null = null;

async function loadBank(): Promise<BankQuestion[]> {
  if (bankCache) return bankCache;
  const rows = await prisma.question.findMany({
    where: { correctLetter: { not: null }, customExamId: null },
    orderBy: { number: 'asc' },
    select: { id: true, number: true, imagePath: true, contents: { select: { lang: true, text: true } } },
  });
  bankCache = rows.map((q) => ({
    id: q.id,
    number: q.number,
    imagePath: q.imagePath,
    text: (q.contents.find((c) => c.lang === 'EN') ?? q.contents[0])?.text ?? '',
  }));
  return bankCache;
}

/**
 * Bank questions matching the lesson theme, best keyword first, padded up to 6
 * so the exercise is never empty when the bank has few matching questions.
 */
async function pickQuiz(keywords: string[]): Promise<BankQuestion[]> {
  const bank = await loadBank();
  const lower = keywords.map((k) => k.toLowerCase());
  const scored = bank
    .map((q) => {
      const text = q.text.toLowerCase();
      const rank = lower.findIndex((k) => text.includes(k));
      return { q, rank };
    })
    .filter((r) => r.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.q.number - b.q.number);
  const matches = scored.map((r) => r.q);
  const matched = new Set(matches.map((m) => m.id));
  const fill = bank.filter((q) => !matched.has(q.id));
  return [...matches, ...fill].slice(0, 6);
}

async function ensureLesson(def: LessonDef): Promise<string> {
  const existing = await prisma.lesson.findUnique({ where: { slug: def.slug }, select: { id: true } });
  if (existing) return existing.id;

  const quiz = await pickQuiz(def.quizKeywords);
  const cover = quiz.find((q) => q.imagePath)?.imagePath ?? null;

  const lesson = await prisma.lesson.create({
    data: {
      slug: def.slug,
      category: def.category,
      coverPath: cover,
      status: 'PUBLISHED',
      order: def.order,
      titles: { create: def.titles },
      blocks: {
        create: def.blocks.map((contents, i) => ({
          order: i,
          imagePath: i === 1 ? cover : null,
          contents: { create: contents },
        })),
      },
      quizItems: { create: quiz.map((q, i) => ({ questionId: q.id, order: i })) },
    },
    select: { id: true },
  });

  console.log(
    `[seed] Created lesson "${def.slug}" (${def.blocks.length} blocks, ${quiz.length} quiz questions)`,
  );
  return lesson.id;
}

async function ensureCourse(lessonIds: string[]) {
  const existing = await prisma.course.findUnique({
    where: { code: COURSE_CODE },
    include: { lessonLinks: true },
  });

  if (!existing) {
    const course = await prisma.course.create({
      data: {
        code: COURSE_CODE,
        category: 'Law',
        status: 'PUBLISHED',
        order: 1,
        titles: { create: COURSE_TITLES },
        lessonLinks: { create: lessonIds.map((lessonId, i) => ({ lessonId, order: i })) },
      },
      select: { id: true },
    });
    console.log(`[seed] Created course "${COURSE_CODE}" with ${lessonIds.length} lessons`);
    return course.id;
  }

  const linked = new Set(existing.lessonLinks.map((l) => l.lessonId));
  for (let i = 0; i < lessonIds.length; i++) {
    if (!linked.has(lessonIds[i])) {
      await prisma.courseLesson.create({
        data: { courseId: existing.id, lessonId: lessonIds[i], order: i },
      });
      console.log(`[seed] Linked lesson ${lessonIds[i]} to course "${COURSE_CODE}"`);
    }
  }
  return existing.id;
}

export async function ensureGazetteLessons() {
  const lessonIds: string[] = [];
  for (const def of LESSONS) {
    lessonIds.push(await ensureLesson(def));
  }
  await ensureCourse(lessonIds);
}
