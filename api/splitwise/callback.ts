// pages/api/splitwise/callback.ts
import { NextApiRequest, NextApiResponse } from 'next';
import { createClient } from '@supabase/supabase-js';
import { splitwise } from '../../../utils/splitwise';

const supabase = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    const { oauth_token, oauth_verifier } = req.query;

    if (!oauth_token || !oauth_verifier) {
        return res.status(400).send('Parâmetros de OAuth ausentes.');
    }

    try {
        // 1. RECUPERAR O SECRET TEMPORÁRIO E O USER ID
        const { data: tempTokenData, error: fetchError } = await supabase
            .from('oauth_temp_secrets')
            .select('oauth_token_secret, user_id')
            .eq('oauth_token', oauth_token as string)
            .single();

        if (fetchError || !tempTokenData) {
            console.error('Erro ao buscar secret temporário:', fetchError);
            return res.status(400).send('Token de requisição inválido ou expirado.');
        }

        const { oauth_token_secret: request_token_secret, user_id } = tempTokenData;

        // 2. TROCAR POR ACCESS TOKEN DEFINITIVO
        const { access_token, access_token_secret } = await splitwise.getAccessToken(
            oauth_token as string,
            oauth_verifier as string,
            request_token_secret
        );

        // 3. PERSISTIR NO SUPABASE (Token Definitivo)
        const { error: upsertError } = await supabase.from('splitwise_tokens').upsert({
            user_id: user_id, // Usamos o ID que salvamos antes do redirecionamento
            access_token,
            access_token_secret,
        });

        if (upsertError) throw upsertError;

        // 4. LIMPAR O REGISTRO TEMPORÁRIO
        await supabase.from('oauth_temp_secrets').delete().eq('oauth_token', oauth_token as string);

        // 5. SUCESSO: Redireciona de volta para o front-end
        res.redirect('/dashboard?splitwise=connected'); // Mude a URL para sua página de sucesso

    } catch (error) {
        console.error('Erro no Callback Splitwise:', error);
        res.status(500).send('Erro ao finalizar a conexão com Splitwise.');
    }
}