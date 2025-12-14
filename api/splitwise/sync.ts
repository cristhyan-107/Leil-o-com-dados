import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { splitwise } from '../utils/splitwise.js';
import moment from 'moment';

const supabase = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export default async function handler(req: VercelRequest, res: VercelResponse) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    // extract User ID from request logic (headers, body, etc)
    const USER_ID = 'PLACEHOLDER_USER_ID';

    try {
        // 1. Get tokens
        const { data: tokenData, error: tokenError } = await supabase
            .from('splitwise_tokens')
            .select('access_token, access_token_secret')
            .eq('user_id', USER_ID)
            .single();

        if (tokenError || !tokenData) {
            return res.status(401).json({ error: 'User not connected to Splitwise' });
        }

        // 2. Fetch expenses (last 30 days)
        const thirtyDaysAgo = moment().subtract(30, 'days').format('YYYY-MM-DDTHH:mm:ss');
        const expensesData = await splitwise.getExpenses(
            tokenData.access_token,
            tokenData.access_token_secret,
            thirtyDaysAgo
        );

        const expenses = expensesData.expenses || [];

        // 3. Transform and Upsert
        const upsertData = expenses.map((exp: any) => {
            // Logic to determine if it's income or expense for the user?
            // Splitwise returns total cost. You might need to check 'users' array in expense to see user's share.
            // For simplicity per prompt: "Map JSON ... to fluxo_caixa table".
            // We will map the 'cost' as negative value (expense).
            // 'group_id' can be mapped if available.

            return {
                user_id: USER_ID,
                origem_splitwise_id: exp.id,
                descricao: exp.description,
                valor: parseFloat(exp.cost) * -1, // Assuming cost is usually an expense
                data: exp.date ? exp.date.split('T')[0] : new Date().toISOString().split('T')[0],
                group_id: exp.group_id || null,
                categoria: exp.category ? exp.category.name : null
            };
        });

        if (upsertData.length > 0) {
            const { error: upsertError } = await supabase
                .from('fluxo_caixa')
                .upsert(upsertData, { onConflict: 'origem_splitwise_id' }); // Use the unique constraint

            if (upsertError) throw upsertError;
        }

        res.status(200).json({ success: true, count: upsertData.length });

    } catch (error: any) {
        console.error('Splitwise Sync Error:', error);
        res.status(500).json({ error: error.message });
    }
}
