// The journey: two expeditions, six regions (one per chapter of the 5e SVT course), in class order.
// Open expeditions (open: true) sit beside the journey and are playable from the start.

export const EXPEDITIONS = [
  { id: 'vivant', title: 'Voyage dans le vivant', regions: [1, 2, 3, 4] },
  { id: 'terre', title: 'Au cœur de la Terre', regions: [5, 6] },
  { id: 'fluides', title: 'Vents et courants', regions: [7], open: true },
];

export const REGIONS = {
  1: {
    name: 'Le tube digestif', chapter: 'Nutrition des animaux', color: '#c0573e', wall: '#e9b8a6',
    block: 'nutriment', blocks: 'nutriments', pad: 'villosité',
    intro: 'Ton expédition commence à l’intérieur d’un animal. Pousse les nutriments jusqu’aux villosités : c’est là qu’ils passent dans le sang.',
    outro: 'Les nutriments sont dans le sang. Prochaine étape : les plantes, qui fabriquent elles-mêmes leur matière.',
  },
  2: {
    name: 'La forêt', chapter: 'Nutrition des végétaux', color: '#3d7a3a', wall: '#b9d8a8',
    block: 'goutte de sève', blocks: 'gouttes de sève', pad: 'nervure',
    intro: 'Te voici sous les feuilles. Guide la sève jusqu’aux nervures pour nourrir la plante.',
    outro: 'La forêt respire. Direction le marché, pour comprendre ce que nous mangeons.',
  },
  3: {
    name: 'Le marché', chapter: 'Alimentation humaine', color: '#c98a12', wall: '#f0d896',
    block: 'panier', blocks: 'paniers', pad: 'étal',
    intro: 'Le marché est plein de monde. Range les paniers sur les étals pour composer des repas équilibrés.',
    outro: 'Les repas sont prêts. Il est temps de bouger : direction le stade !',
  },
  4: {
    name: 'Le stade', chapter: 'L’organisme pendant un effort', color: '#2f6fa8', wall: '#b3cfe8',
    block: 'ballon', blocks: 'ballons', pad: 'cible',
    intro: 'Pendant l’effort, le cœur et les poumons accélèrent. Place les ballons sur les cibles avant la fin de l’échauffement.',
    outro: 'Première expédition terminée ! La seconde t’emmène sous tes pieds, au cœur de la Terre.',
  },
  5: {
    name: 'La faille', chapter: 'Séismes et risques sismiques', color: '#7a5c3e', wall: '#d6c3a8',
    block: 'rocher', blocks: 'rochers', pad: 'repère',
    intro: 'Le sol a tremblé. Replace les rochers sur les repères des sismologues pour reprendre les mesures.',
    outro: 'Les sismographes fonctionnent à nouveau. Dernière étape : le volcan.',
  },
  6: {
    name: 'Le volcan', chapter: 'Volcans', color: '#b3302b', wall: '#ecb1a6',
    block: 'bloc de basalte', blocks: 'blocs de basalte', pad: 'capteur',
    intro: 'Le volcan se réveille. Pose les blocs de basalte sur les capteurs pour surveiller l’éruption.',
    outro: 'Le volcan est sous surveillance. Ton expédition est terminée !',
  },
  7: {
    name: 'L’océan et le ciel', chapter: 'La dynamique des fluides sur Terre', color: '#1f6f86', wall: '#a9d3df',
    block: 'bouée météo', blocks: 'bouées météo', pad: 'point de mesure',
    intro: 'Une tempête a dispersé les bouées météo de l’Atlantique. Replace-les sur leurs points de mesure pour suivre à nouveau les vents et les courants.',
    outro: 'Les bouées mesurent de nouveau la pression, le vent et la température de l’eau. Tu sais maintenant pourquoi l’air et l’eau bougent sur Terre !',
  },
};

export const LEVELS_PER_REGION = 7;
