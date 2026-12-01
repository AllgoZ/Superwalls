// The product catalog imported by catalog-import.mjs. `folder` is a folder inside "product images" and is also the
// price in rupees. Every picture in a folder must be listed; the first one is the product's main picture.

export const CATEGORIES = [
  { slug: "combo-packs", name: "Combo Packs", sortOrder: 0 },
  { slug: "wall-protection-film", name: "Wall Protection Film", sortOrder: 1 },
  { slug: "super-sponge", name: "Super Sponge", sortOrder: 2 },
];

const GUIDE = ["Glossy Marble Backsplash Protection Guide.png", "Wall protection film on a kitchen wall, 60 cm × 200 cm (2 ft × 6.5 ft)"];
const FILM = "Anti-stain wall protection film for kitchen walls: waterproof, stain resistant, heat resistant and easy to clean. Each roll is 60 cm × 200 cm (2 ft × 6.5 ft).";
const SPONGE = "Super Sponge wall eraser for walls and kitchen surfaces: tough cleaning, non-scratch, long lasting, multi-surface use.";

export const PRODUCTS = [
  {
    folder: "149",
    id: "super-sponge-2-pack",
    category: "super-sponge",
    name: "Super Sponge – Pack of 2",
    tagline: "Wall & kitchen cleaner",
    unit: "2 sponges",
    description: `Pack of 2. ${SPONGE}`,
    images: [
      ["149.jpeg", "Super Sponge wall eraser, pack of 2"],
      ["Super Sponge Wall Erasers (1).png", "Two wrapped Super Sponge wall erasers"],
      ["Woman Erasing Colorful Wall Scribbles.png", "Wiping crayon scribbles off a wall with a Super Sponge"],
    ],
  },
  {
    folder: "299",
    id: "wall-film-1-roll",
    category: "wall-protection-film",
    name: "Wall Protection Film – 1 Roll",
    tagline: "Waterproof & stain resistant",
    unit: "1 roll",
    description: `One roll. ${FILM}`,
    images: [["299.jpeg", "Kitchen wall protection film, 1 roll"], GUIDE],
  },
  {
    folder: "399",
    id: "combo-1-roll-2-sponges",
    category: "combo-packs",
    name: "Combo: 1 Film Roll + 2 Sponges",
    tagline: "Clean & protect your walls",
    unit: "1 roll + 2 sponges",
    description: `Includes 1 film roll and 2 Super Sponges.\n\n${FILM}\n\n${SPONGE}`,
    images: [
      ["399.jpeg", "Combo of 1 wall protection film roll and 2 Super Sponges"],
      ["SuperWalls Cleaning Kit on Marble.png", "Film roll and two Super Sponges on a marble counter"],
      GUIDE,
    ],
  },
  {
    folder: "499",
    id: "wall-film-2-rolls",
    category: "wall-protection-film",
    name: "Wall Protection Film – 2 Rolls",
    tagline: "Invisible wall shield",
    unit: "2 rolls",
    description: `Two rolls. ${FILM}`,
    images: [["499.jpeg", "Anti-stain wall protection film, 2 rolls"], GUIDE],
  },
  {
    folder: "599",
    id: "combo-2-rolls-2-sponges",
    category: "combo-packs",
    name: "Combo: 2 Film Rolls + 2 Sponges",
    tagline: "Complete wall protection",
    unit: "2 rolls + 2 sponges",
    description: `Includes 2 film rolls and 2 Super Sponges.\n\n${FILM}\n\n${SPONGE}`,
    images: [
      ["599.jpeg", "Combo of 2 wall protection film rolls and 2 Super Sponges"],
      ["SuperWalls Protection & Cleaning Set.png", "Two film rolls and two Super Sponges on a marble counter"],
      GUIDE,
    ],
  },
  {
    folder: "899",
    id: "combo-4-rolls-2-sponges",
    category: "combo-packs",
    name: "Combo: 4 Film Rolls + 2 Free Sponges",
    tagline: "Home wall care value pack",
    unit: "4 rolls + 2 sponges",
    description: `Includes 4 film rolls, with 2 Super Sponges free.\n\n${FILM}\n\n${SPONGE}`,
    images: [
      ["899.jpeg", "Value combo of 4 wall protection film rolls with 2 free Super Sponges"],
      ["SuperWalls Cleaning Essentials Flat Lay.png", "Four film rolls and two Super Sponges on a marble counter"],
      GUIDE,
    ],
  },
];
