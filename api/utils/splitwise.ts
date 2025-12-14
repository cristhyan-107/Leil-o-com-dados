import OAuth from 'oauth-1.0a';
import crypto from 'crypto';
import axios from 'axios';
import moment from 'moment';

const CONSUMER_KEY = process.env.SPLITWISE_CONSUMER_KEY!;
const CONSUMER_SECRET = process.env.SPLITWISE_CONSUMER_SECRET!;

if (!CONSUMER_KEY || !CONSUMER_SECRET) {
    throw new Error('Missing Splitwise Consumer Key or Secret');
}

const oauth = new OAuth({
    consumer: { key: CONSUMER_KEY, secret: CONSUMER_SECRET },
    signature_method: 'HMAC-SHA1',
    hash_function(base_string, key) {
        return crypto.createHmac('sha1', key).update(base_string).digest('base64');
    },
});

export const splitwise = {
    getRequestToken: async () => {
        const requestData = {
            url: 'https://secure.splitwise.com/api/v3.0/get_request_token',
            method: 'POST',
        };
        const authHeader = oauth.toHeader(oauth.authorize(requestData));

        const response = await axios.post(
            requestData.url,
            {},
            { headers: { ...authHeader } }
        );

        // Parse response: oauth_token=...&oauth_token_secret=...
        const params = new URLSearchParams(response.data);

        return {
            oauth_token: params.get('oauth_token')!,
            oauth_token_secret: params.get('oauth_token_secret')!,
            auth_url: `https://secure.splitwise.com/authorize?oauth_token=${params.get('oauth_token')}`,
        };
    },

    getAccessToken: async (oauth_token: string, oauth_token_secret: string, oauth_verifier: string) => {
        const requestData = {
            url: 'https://secure.splitwise.com/api/v3.0/get_access_token',
            method: 'POST',
            data: { oauth_verifier },
        };

        const token = { key: oauth_token, secret: oauth_token_secret };
        const authHeader = oauth.toHeader(oauth.authorize(requestData, token));

        const response = await axios.post(
            requestData.url,
            requestData.data,
            { headers: { ...authHeader, 'Content-Type': 'application/json' } } // Axis serializes data to JSON by default
        );

        const params = new URLSearchParams(response.data);
        return {
            access_token: params.get('oauth_token')!,
            access_token_secret: params.get('oauth_token_secret')!,
        };
    },

    getExpenses: async (access_token: string, access_token_secret: string, dated_after?: string) => {
        let url = 'https://secure.splitwise.com/api/v3.0/get_expenses';
        if (dated_after) {
            url += `?dated_after=${dated_after}`;
        }

        const requestData = {
            url: url,
            method: 'GET',
        };

        const token = { key: access_token, secret: access_token_secret };
        const authHeader = oauth.toHeader(oauth.authorize(requestData, token));

        const response = await axios.get(requestData.url, {
            headers: { ...authHeader },
        });

        return response.data;
    },
};
