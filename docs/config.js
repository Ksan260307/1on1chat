/*
 * ▼▼▼ デプロイ後に、ここを自分の Deno Deploy の URL に書き換えてください ▼▼▼
 *
 *   例: window.CLOUDCHAT_SERVER = "wss://my-cloudchat.deno.dev";
 *
 * 空文字のままだと、アプリを配信しているのと同じオリジンへ接続します
 * （ローカルの `npm start` で開いた場合はそのまま動きます）。
 * GitHub Pages で公開する場合は、必ず Deno Deploy の wss:// URL を設定してください。
 * URL の末尾に `?server=wss://...` を付けて一時的に上書きすることもできます。
 */
window.CLOUDCHAT_SERVER = "";
