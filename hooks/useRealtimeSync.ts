import { useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export function useRealtimeSync(
  tables: string[],
  userId: string | undefined,
  onChange: () => void,
) {
  useEffect(() => {
    if (!userId) return;

    const channel = supabase.channel(`realtime-${tables.join('-')}-${userId}`);

    tables.forEach((table) => {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table,
          filter: `user_id=eq.${userId}`,
        },
        () => onChange(),
      );
    });

    channel.subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, tables.join(','), onChange]);
}
