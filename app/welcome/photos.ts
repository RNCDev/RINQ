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
];
