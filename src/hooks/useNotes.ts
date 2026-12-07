import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.ts';
import { useAuth } from './useAuth.ts';

export function useNotes() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id || 'guest';

  const notesQueryKey = ['notes', userId];
  const cardsQueryKey = ['flashcards', userId];
  const dueCardsQueryKey = ['flashcards', 'due', userId];
  const quizQueryKey = ['quiz_questions', userId];

  const notesQuery = useQuery({
    queryKey: notesQueryKey,
    queryFn: () => api.getNotes(userId),
    enabled: Boolean(userId),
  });

  const cardsQuery = useQuery({
    queryKey: cardsQueryKey,
    queryFn: () => api.getFlashcards(userId),
    enabled: Boolean(userId),
  });

  const dueCardsQuery = useQuery({
    queryKey: dueCardsQueryKey,
    queryFn: () => api.getDueCards(userId),
    enabled: Boolean(userId),
  });

  const quizQuery = useQuery({
    queryKey: quizQueryKey,
    queryFn: () => api.getQuizQuestions(userId),
    enabled: Boolean(userId),
  });

  const createNoteMutation = useMutation({
    mutationFn: (note: { title: string; body: string; topicId?: string | null }) =>
      api.createNote(userId, note),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notesQueryKey }),
  });

  const generateNoteWithAIMutation = useMutation({
    mutationFn: (params: {
      topic: string;
      subject?: string;
      focusAreas?: string;
      depth?: 'concise' | 'standard' | 'comprehensive';
      topicId?: string | null;
    }) => api.generateNoteWithAI(userId, params),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notesQueryKey }),
  });

  const deleteNoteMutation = useMutation({
    mutationFn: (noteId: string) => api.deleteNote(userId, noteId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notesQueryKey }),
  });

  const summarizeMutation = useMutation({
    mutationFn: (noteId: string) => api.summarizeNote(userId, noteId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notesQueryKey }),
  });

  const generateCardsMutation = useMutation({
    mutationFn: (noteId: string) => api.generateCards(userId, noteId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: cardsQueryKey });
      queryClient.invalidateQueries({ queryKey: dueCardsQueryKey });
    },
  });

  const reviewCardMutation = useMutation({
    mutationFn: ({ cardId, intervalDays }: { cardId: string; intervalDays: number }) =>
      api.reviewCard(userId, cardId, intervalDays),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: cardsQueryKey });
      queryClient.invalidateQueries({ queryKey: dueCardsQueryKey });
    },
  });

  const generateQuizMutation = useMutation({
    mutationFn: (noteId: string) => api.generateQuiz(userId, noteId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: quizQueryKey }),
  });

  const submitAnswerMutation = useMutation({
    mutationFn: (attempt: {
      questionId: string;
      chosenIndex: number;
      correct: boolean;
      topicId?: string | null;
    }) => api.submitQuizAnswer(userId, attempt),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['topics', userId] });
      queryClient.invalidateQueries({ queryKey: ['progress', userId] });
    },
  });

  return {
    notes: notesQuery.data || [],
    cards: cardsQuery.data || [],
    dueCards: dueCardsQuery.data || [],
    quizQuestions: quizQuery.data || [],
    isLoading: notesQuery.isLoading || cardsQuery.isLoading,
    createNote: createNoteMutation.mutateAsync,
    generateNoteWithAI: generateNoteWithAIMutation.mutateAsync,
    isGeneratingNote: generateNoteWithAIMutation.isPending,
    deleteNote: deleteNoteMutation.mutateAsync,
    summarizeNote: summarizeMutation.mutateAsync,
    generateCards: generateCardsMutation.mutateAsync,
    generateQuiz: generateQuizMutation.mutateAsync,
    submitQuizAnswer: submitAnswerMutation.mutateAsync,
    reviewCard: (cardId: string, intervalDays: number) =>
      reviewCardMutation.mutateAsync({ cardId, intervalDays }),
  };
}
