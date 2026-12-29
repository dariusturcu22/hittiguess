export interface PracticeSong {
  artist: string;
  title: string;
  year: number;
}

// Every year appears once, so each question has one right answer.
export const PRACTICE_SONGS: PracticeSong[] = [
  { artist: "Queen", title: "Bohemian Rhapsody", year: 1975 },
  { artist: "Nirvana", title: "Smells Like Teen Spirit", year: 1991 },
  { artist: "Adele", title: "Rolling in the Deep", year: 2010 },
  { artist: "Spice Girls", title: "Wannabe", year: 1996 },
  { artist: "The Beatles", title: "Hey Jude", year: 1968 },
  { artist: "The Weeknd", title: "Blinding Lights", year: 2019 },
  { artist: "Madonna", title: "Like a Prayer", year: 1989 },
  { artist: "Lady Gaga", title: "Poker Face", year: 2008 },
  { artist: "John Lennon", title: "Imagine", year: 1971 },
  { artist: "Oasis", title: "Wonderwall", year: 1995 },
  { artist: "Bon Jovi", title: "Livin' on a Prayer", year: 1986 },
  { artist: "Daft Punk", title: "Get Lucky", year: 2013 },
  { artist: "ABBA", title: "Dancing Queen", year: 1976 },
  { artist: "Ed Sheeran", title: "Shape of You", year: 2017 },
  { artist: "Bee Gees", title: "Stayin' Alive", year: 1977 },
  { artist: "Beyoncé", title: "Crazy in Love", year: 2003 },
];

export function shuffledSongs(random: () => number = Math.random): PracticeSong[] {
  return PRACTICE_SONGS.map((song) => ({ song, order: random() }))
    .sort((first, second) => first.order - second.order)
    .map(({ song }) => song);
}
