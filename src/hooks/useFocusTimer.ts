import { useContext } from 'react';
import { FocusTimerContext, FocusTimerContextType } from '../context/focusTimerContextDef.ts';

export const useFocusTimer = (): FocusTimerContextType => {
  const context = useContext(FocusTimerContext);
  if (!context) {
    throw new Error('useFocusTimer must be used within a FocusTimerProvider');
  }
  return context;
};
