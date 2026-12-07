import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.ts';
import { useAuth } from './useAuth.ts';
import { Topic } from '../lib/types.ts';

export function useTopics() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id || 'guest';

  const queryKey = ['topics', userId];

  const topicsQuery = useQuery({
    queryKey,
    queryFn: () => api.getTopics(userId),
    enabled: Boolean(userId),
  });

  const createTopicsMutation = useMutation({
    mutationFn: (newTopics: Array<Omit<Topic, 'id' | 'user_id'>>) =>
      api.createTopics(userId, newTopics),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  const updateTopicMutation = useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: Partial<Topic> }) =>
      api.updateTopic(userId, id, updates),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  const deleteTopicMutation = useMutation({
    mutationFn: (id: string) => api.deleteTopic(userId, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  const clearTopicsMutation = useMutation({
    mutationFn: () => api.clearTopics(userId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  const seedSampleMutation = useMutation({
    mutationFn: () => api.seedSampleTopics(userId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  const rebalanceMutation = useMutation({
    mutationFn: () => api.rebalanceTopics(userId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  const adaptEstimatesMutation = useMutation({
    mutationFn: (topicId: string) => api.adaptEstimates(userId, topicId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });

  return {
    topics: topicsQuery.data || [],
    isLoading: topicsQuery.isLoading,
    createTopics: createTopicsMutation.mutateAsync,
    updateTopic: (id: string, updates: Partial<Topic>) =>
      updateTopicMutation.mutateAsync({ id, updates }),
    deleteTopic: deleteTopicMutation.mutateAsync,
    clearTopics: clearTopicsMutation.mutateAsync,
    seedSampleTopics: seedSampleMutation.mutateAsync,
    rebalanceTopics: rebalanceMutation.mutateAsync,
    adaptEstimates: adaptEstimatesMutation.mutateAsync,
  };
}
