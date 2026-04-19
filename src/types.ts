export interface Persona {
  title: string;
  bio: string;
  traits: string[];
  power_move: string;
}

export interface Question {
  q: string;
  options: {
    A: string;
    B: string;
    C: string;
    D: string;
  };
  answer: 'A' | 'B' | 'C' | 'D';
  points: number;
}

export interface GameData {
  persona: Persona;
  questions: Question[];
}

export enum GamePhase {
  START = 'START',
  INPUTS = 'INPUTS',
  GENERATING = 'GENERATING',
  REVEAL = 'REVEAL',
  QUIZ = 'QUIZ',
  RESULTS = 'RESULTS'
}

export interface UserInputs {
  app: string;
  usageHabit: string;
  timePref: string;
}
