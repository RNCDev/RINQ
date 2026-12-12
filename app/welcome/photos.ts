/**
 * Hero photo candidates for the welcome screen. Swipe through them on the page;
 * ?photo=N opens on one. Each photo's credit shows while it is on screen.
 */
export type HeroPhoto = {
  src: string;
  label: string;
  alt: string;
  /** CSS object-position, so the subject stays clear of the text column. */
  focus: string;
  credit?: { author: string; source: string; license?: string; licenseUrl?: string };
};

const BY_SA = "https://creativecommons.org/licenses/by-sa/4.0/";

export const HERO_PHOTOS: HeroPhoto[] = [
  {
    src: "/hero/1-wsc-rink.jpg", label: "Wissahickon rink", focus: "70% 50%",
    alt: "The ice at Wissahickon Skating Club, seen through the glass",
    credit: { author: "Peetlesnumber1", source: "https://commons.wikimedia.org/wiki/File:Wissahickon_Skating_Club_interior.jpg", license: "CC BY-SA 4.0", licenseUrl: BY_SA },
  },
  {
    src: "/hero/2-wsc-rink-renovated.jpg", label: "Renovated rink", focus: "60% 50%",
    alt: "The renovated Wissahickon rink seen from the stands, under a white steel roof",
    credit: { author: "Delran Builders", source: "https://delranbuilders.com/project/wissahickon-skating-club/" },
  },
];
