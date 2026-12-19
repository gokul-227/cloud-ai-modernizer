# Add an AI provider

Free during launch — bring your own AI key. Your provider may charge your organisation for requests. Choose a provider and plan that do not train on your code. Check retention, region and any downstream model providers too.

1. As an organisation owner or admin, open **Settings → AI provider → Add provider**.
2. Choose a preset or **Custom**. Check the base URL carefully. The service sends your key and review material to that address. Use the OpenAI-compatible API root, without `/chat/completions`, credentials or query parameters. For Azure, replace the example resource name and enter the deployment name as the model. For Ollama, enter the reachable API root ending in `/v1`. Ollama can work without a key.
3. Enter the model name and API key. Save, then select **Test connection**. This sends one short prompt without project data and waits up to 15 seconds. A successful test checks chat access. Reviews also need JSON output and enough model capacity.
4. Add up to three providers. Use **Move up** or **Move down** to set the order. The next provider can receive the same code if a request fails. Check the notice about platform fallback before starting a review.
5. To rotate a key, select **Edit**, enter the replacement and test again. Leaving it blank keeps the key for the same provider and URL. Only the last four characters are shown. **Delete** removes the saved entry. Revoke unused keys with the provider too.

For **auth failed**, check the key and its permissions. For **model not found**, check the name and endpoint. For **rate limited**, wait or check your quota. For **unreachable**, check the URL, DNS, TLS and chat response format. If all providers fail, the report marks missing analysis and keeps the checks that ran.

## Platform settings

Apply migration `0015` before using this version. Use the same managed `ACF_ENCRYPTION_KEY` as integrations. Keep it stable so existing credentials remain readable.

- Set `ACF_PLATFORM_AI_FALLBACK=false` for the launch policy. The default is true, so configured platform providers can receive code when organisation providers fail or are absent.
- Keep `ACF_ALLOW_PRIVATE_AI_URLS=false` (default) on shared deployments. Enabling it allows HTTP and internal destinations for **all** organisations, including sensitive network services. Only consider this on isolated installations with restricted outbound access. HTTP can expose keys and code.
