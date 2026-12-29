import { createMcpHandler, McpServer } from 'npm:@modelcontextprotocol/server@2.6.0';
import { pipeline } from 'npm:@supabase/middleware@1.0.0';
import { withOAuthProtectedResource, withSupabase } from 'npm:@supabase/server@1.10.0';
import { z } from 'npm:zod@4';

const card = z.object({
  front: z.string().trim().min(1).max(4000),
  back: z.string().trim().min(1).max(12000),
});
const result = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] });

Deno.serve(pipeline(
  [withOAuthProtectedResource(), withSupabase({ auth: 'user' })],
  async (req, { supabase }) => {
    const handler = createMcpHandler(() => {
      const server = new McpServer({ name: 'AIEB study cards', version: '1.0.0' });
      server.registerTool('aieb_list_passages', {
        description: 'List only passages explicitly shared with AIEB cloud by the signed-in user.',
        inputSchema: z.object({ limit: z.number().int().min(1).max(100).default(30) }),
        annotations: { readOnlyHint: true },
      }, async ({ limit }) => {
        const { data, error } = await supabase.from('aieb_passages')
          .select('id,title,created_at').order('created_at', { ascending: false }).limit(limit);
        if (error) throw new Error(error.message);
        return result(data);
      });
      server.registerTool('aieb_read_passage', {
        description: 'Read a passage explicitly shared by the signed-in user.',
        inputSchema: z.object({ id: z.string().uuid() }),
        annotations: { readOnlyHint: true },
      }, async ({ id }) => {
        const { data, error } = await supabase.from('aieb_passages').select('id,title,body').eq('id', id).single();
        if (error) throw new Error(error.message);
        return result(data);
      });
      server.registerTool('aieb_propose_cards', {
        description: 'Propose study cards based on a shared passage. The user reviews them in AIEB.',
        inputSchema: z.object({
          passage_id: z.string().uuid(), deck: z.string().trim().min(1).max(100),
          cards: z.array(card).min(1).max(100),
        }),
      }, async ({ passage_id, deck, cards }) => {
        // RLS and the composite foreign key enforce ownership of the passage.
        const { data, error } = await supabase.from('aieb_card_proposals')
          .insert({ passage_id, deck, cards }).select('id,status').single();
        if (error) throw new Error(error.message);
        return result(data);
      });
      return server;
    });
    return handler.fetch(req);
  },
));
