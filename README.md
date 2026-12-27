# PREMİUM R.E saytı

## Kompüterdə açmaq
`baslat.bat` faylını iki dəfə klikləyin. Sayt http://localhost:3000, admin panel http://localhost:3000/admin ünvanında açılır. Brauzer saytdan tez açılsa, səhifəni yeniləyin. Pəncərəni bağlayanda sayt dayanır.

Admin panelə ilk girişdə öz adınızı, giriş adınızı və şifrənizi yaradırsınız. Bu səhifə yalnız bir dəfə açılır.

## İlk addımlar
1. **Parametrlər**: WhatsApp nömrəsi, mail, telefon, təcili zəng nömrəsi, ünvan.
2. **Liftlər, Ehtiyat hissələri, Görülən işlər**: nümunələri öz məlumat və şəkillərinizlə əvəz edin.
3. **Səhifə mətnləri** və **Səhifə şəkilləri**: istədiyinizi dəyişin.
4. **Parametrlər → Mail bildirişləri**: yeni sifarişlər mailinizə avtomatik gəlsin deyə.
5. **Poçt**: poçt qutusunu qoşun, məktublara paneldən baxın və cavab yazın. Yalnız əsas admin görür.
6. **Parametrlər → WhatsApp bildirişləri**: yeni sifarişlər WhatsApp nömrənizə avtomatik gəlsin deyə. Addımlar həmin bölmədədir.

## Məlumatlar harada saxlanılır
Hər şey `data` qovluğundadır: baza, şəkillər, videolar. Ehtiyat nüsxə üçün saytı dayandırıb bu qovluğu bütöv köçürün. Admin paneldəki "Nüsxəni yüklə" yalnız bazanı verir, şəkilləri vermir.

## İnternetə qoymaq
Lazımdır: Node.js 22.13 və ya yeni olan server (VPS), domen, HTTPS. Adi PHP hostinqi uyğun deyil.

1. Layihəni `node_modules` olmadan serverə köçürün, orada `npm ci --omit=dev` işə salın.
2. `.env` faylı yaradın:

   ```
   NODE_ENV=production
   PORT=3000
   HOST=127.0.0.1
   SITE_URL=https://domeniniz.az
   TRUST_PROXY=1
   SETUP_KEY=uzun-tesadufi-soz
   ```
3. `node --env-file=.env server.js` əmrini daimi xidmət kimi qurun (systemd və ya pm2).
4. Nginx və ya Caddy ilə HTTPS-i 3000 portuna yönləndirin. Nginx-də `client_max_body_size 300m;` yazın ki, video yüklənsin.
5. Hesab hələ yaradılmayıbsa, `https://domeniniz.az/admin/qurasdirma?key=SETUP_KEY` ünvanını açın.

## Sınaq
`npm test` müvəqqəti baza ilə işləyir, real məlumatlara toxunmur.
