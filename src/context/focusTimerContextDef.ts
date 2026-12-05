import { createContext } from 'react';

export type FocusMode = 'stopwatch' | 'pomodoro';
export type PomoMinutes = 25 | 50;

export interface FocusTimerState {
  mode: FocusMode;
  pomoMinutes: PomoMinutes;
  isRunning: boolean;
  seconds: number;
  selectedTopicId: string | null;
  startedAt: string | null;
}

export interface FocusTimerContextType {
  state: FocusTimerState;
  setMode: (mode: FocusMode) => void;
  setPomoMinutes: (pomo: PomoMinutes) => void;
  setSelectedTopicId: (topicId: string | null) => void;
  start: () => void;
  pause: () => void;
  toggle: () => void;
  finishAndLog: () => Promise<{ minutesLogged: number }>;
  reset: () => void;
}

export const FocusTimerContext = createContext<FocusTimerContextType | undefined>(undefined);
