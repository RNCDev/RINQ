/**
 * Hero photo candidates for the welcome screen. Swipe through them on the page;
 * ?photo=N opens on one. Commons photos need their credit shown while on screen.
 */
export type HeroPhoto = {
  src: string;
  label: string;
  alt: string;
  /** CSS object-position, so the subject stays clear of the text column. */
  focus: string;
  credit?: { author: string; source: string; license: string; licenseUrl: string };
};

const BY = "https://creativecommons.org/licenses/by/4.0/";
const BY_SA = "https://creativecommons.org/licenses/by-sa/4.0/";

export const HERO_PHOTOS: HeroPhoto[] = [
  {
    src: "/hero/1-wsc-rink.jpg", label: "Wissahickon rink", focus: "70% 50%",
    alt: "The ice at Wissahickon Skating Club, seen through the glass",
    credit: { author: "Peetlesnumber1", source: "https://commons.wikimedia.org/wiki/File:Wissahickon_Skating_Club_interior.jpg", license: "CC BY-SA 4.0", licenseUrl: BY_SA },
  },
  {
    src: "/hero/2-club-team.jpg", label: "Club team photo", focus: "62% 40%",
    alt: "Wissahickon hockey players in club jerseys, posed together on the ice",
  },
  {
    src: "/hero/3-hobey-baker.jpg", label: "Arena and Zamboni", focus: "60% 50%",
    alt: "A Zamboni resurfacing the ice under a wooden arena roof",
    credit: { author: "Kenneth C. Zirkel", source: "https://commons.wikimedia.org/wiki/File:Zamboni_at_Hobey_Baker_Memorial_Rink.jpg", license: "CC BY 4.0", licenseUrl: BY },
  },
  {
    src: "/hero/4-skates.jpg", label: "Skates on the ice", focus: "65% 55%",
    alt: "A pair of hockey skates resting on scratched ice",
    credit: { author: "Santeri Viinamäki", source: "https://commons.wikimedia.org/wiki/File:Ice_hockey_skates_on_ice.jpg", license: "CC BY-SA 4.0", licenseUrl: BY_SA },
  },
  {
    src: "/hero/5-rennie-dusk.jpg", label: "Outdoor rink at dusk", focus: "60% 60%",
    alt: "An outdoor rink at dusk with a Zamboni crossing fresh ice",
    credit: { author: "Chicken4War", source: "https://commons.wikimedia.org/wiki/File:Rennie_Park_Ice_Rink_and_Zamboni,_Toronto_2025.jpg", license: "CC BY-SA 4.0", licenseUrl: BY_SA },
  },
  {
    src: "/hero/6-warmups.jpg", label: "Team warm-ups", focus: "62% 50%",
    alt: "An amateur hockey team warming up on a bright indoor rink",
    credit: { author: "Swul", source: "https://commons.wikimedia.org/wiki/File:Ice_Dragons_during_warmups_at_the_TCQHA_Summer_League_Championships_2026,_St._Louis_Park,_MN.jpg", license: "CC BY 4.0", licenseUrl: BY },
  },
];
