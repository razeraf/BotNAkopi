// @ts-ignore: Deno standard library import
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";

declare const Deno: any;

serve(async (req: Request) => {
  const url = new URL(req.url);

  // --- 1. VERIFIKASI WEBHOOK ---
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");
    if (mode === "subscribe" && token === "NAKOPITOKE") {
      return new Response(challenge, { status: 200 });
    }
    return new Response("Forbidden", { status: 403 });
  }

  // --- 2. TERIMA PESAN ---
  let payload;
  try {
    payload = await req.json();
  } catch (e) {
    return new Response("Invalid JSON", { status: 400 });
  }

  const message = payload.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
  if (!message || message.type !== "text") return new Response("OK", { status: 200 });

  const customerPhone = message.from;
  const userText = message.text.body;
  const lowerText = userText.toLowerCase();

  // --- 3. AMBIL DATA DATABASE & MEMORI ---
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  
  let context = "";
  let useGreeting = true;
  const THREE_HOURS = 3 * 60 * 60 * 1000;

  try {
    const dbRes = await fetch(`${supabaseUrl}/rest/v1/knowledge_base?select=information`, {
      headers: { "apikey": supabaseKey, "Authorization": `Bearer ${supabaseKey}` }
    });
    const kbData = await dbRes.json();
    context = kbData?.map((item: any) => item.information).join("\n\n");

    const sessionRes = await fetch(`${supabaseUrl}/rest/v1/chat_sessions?phone_number=eq.${customerPhone}&select=*`, {
      headers: { "apikey": supabaseKey, "Authorization": `Bearer ${supabaseKey}` }
    });
    const sessionData = await sessionRes.json();

    if (sessionData && sessionData.length > 0) {
      const lastChat = new Date(sessionData[0].last_greeting_at).getTime();
      if (new Date().getTime() - lastChat < THREE_HOURS) {
        useGreeting = false; 
      }
    }

    await fetch(`${supabaseUrl}/rest/v1/chat_sessions`, {
      method: "POST",
      headers: { 
        "apikey": supabaseKey, 
        "Authorization": `Bearer ${supabaseKey}`,
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates" 
      },
      body: JSON.stringify({ 
        phone_number: customerPhone, 
        last_greeting_at: new Date().toISOString() 
      })
    });
  } catch (err) {
    console.error("Database Error:", err);
  }

  // --- 4. LOGIKA JAWABAN MANUAL (FILTER KEYWORDS) ---
  let replyText = "";
  const checkKeywords = (keywords: string[]) => keywords.some(k => lowerText.includes(k));

  if (["p", "halo", "hello", "hai", "oy", "woy", "woi", "hi", "hei", "assalamualaikum", "pagi", "siang", "sore", "malam", "admin", "min", "mimin", "bot"].includes(lowerText)) {
    replyText = useGreeting 
      ? "Halo! 👋\nSaya Nobi, asisten virtual Nakopi. Ada yang bisa saya bantu hari ini seputar kopi? ☕"
      : "Iya Kak, ada yang bisa Nobi bantu lagi? 😊";
  } 
  else if (checkKeywords(["stok", "stock", "sedia", "ada kopi apa", "jual apa aja", "ready", "menu", "varian", "jenis kopi", "arabika", "robusta"])) {
    replyText = "Nakopi menyediakan varian biji kopi nusantara terlengkap mulai dari Arabika, Robusta, Excelsa, hingga House Blend. ☕\n\nUntuk melihat ketersediaan stok dan varian lengkapnya, Kakak bisa langsung cek di sini ya: https://pesan.kopipurwokerto.com/";
  }
  else if (checkKeywords(["harga", "brp", "harganya", "price", "pricelist", "daftar harga", "berapaan", "hrg"])) {
    replyText = "Harga kopi di Nakopi bervariasi tergantung jenis dan beratnya (mulai dari 100gr hingga 1000gr). Untuk melihat daftar harga lengkap masing-masing varian, silakan kunjungi website pemesanan kami di https://pesan.kopipurwokerto.com/ ☕";
  }
  else if (checkKeywords(["lokasi", "alamat", "dmn", "dimana", "map", "maps", "gmaps", "tempat", "toko offline", "offline store", "ancer-ancer", "patokan", "oflen"])) {
    replyText = "Toko offline Nakopi beralamat di Jl. Kh. Agus Salim, Karangpucung, Kec. Purwokerto Sel., Jawa Tengah. Kakak bisa ikuti titik Google Maps berikut ya: https://maps.app.goo.gl/GuvYkqg51JMEeUKR6";
  }
  else if (checkKeywords(["buka", "tutup", "jam", "operasional", "jadwal"])) {
    replyText = "Nakopi buka setiap hari Senin, Rabu, Kamis, Jumat, Sabtu, dan Minggu pukul 09.00 - 21.00 WIB. Khusus untuk hari *Selasa kita tutup* ya, Kak 😊";
  }
  else if (checkKeywords(["pesan", "cara pesen", "mau beli", "beli", "order", "checkout", "co", "link order", "tuku", "tumbas"])) {
    replyText = "Untuk pemesanan secara online, Kakak bisa langsung mengakses tautan ini: https://pesan.kopipurwokerto.com/.\n\nBisa juga datang langsung ke toko kami selama jam operasional ya!";
  }
  else if (checkKeywords(["rekomendasi", "paling enak", "best seller", "laris", "laku", "favorit", "rekomen", "kopi pemula", "enak mana", "top"])) {
    replyText = "Kalau Kakak suka kopi yang best seller, kami sangat merekomendasikan *Arabika Gayo Wine* dan *Arabika Kamojang Wine*. Tapi kalau Kakak pemula, *Arabika Prau* atau *Arabika Gunung Selamet* bisa jadi pilihan yang pas! 🌟";
  }
  else if (checkKeywords(["ongkir", "kirim", "ekspedisi", "jne", "jnt", "pos", "gosend", "gojek", "maxim", "cod", "bayar ditempat"])) {
    replyText = "Luar kota: Pos, JNT, JNE, Tiki (Mulai Rp 11.000). Purwokerto: Gosend/Maxim.\n\nMohon maaf, saat ini kami *belum melayani sistem COD* ya Kak 🙏";
  }
  else if (checkKeywords(["bayar", "tf", "transfer", "qris", "gopay", "dana", "ovo", "shopeepay", "mbanking", "bca", "spay"])) {
    replyText = "Pembayaran bisa melalui *Transfer Bank BCA* (a.n Pradna Paramita: 0461155765) atau menggunakan *QRIS* di offline store Nakopi. 💳";
  }
  else if (checkKeywords(["giling", "bubuk", "biji", "halus", "kasar", "medium", "seduh", "roasting", "sangrai"])) {
    replyText = "Tentu bisa Kak! Saat memesan di website, Kakak bebas memilih kopi dalam bentuk Biji Roasted, Giling Halus, Giling Sedang, atau Giling Kasar tanpa tambahan biaya. ☕";
  }

  // --- 5. LOGIKA GROQ (PENGGANTI GEMINI) ---
  if (replyText === "") {
    try {
      // A. Kirim Status "Mengetik..."
      await fetch(`https://graph.facebook.com/v21.0/${Deno.env.get('WA_PHONE_NUMBER_ID')}/messages`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${Deno.env.get('WA_TOKEN')}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: customerPhone,
          sender_action: "typing_on" 
        })
      });

      // Delay 1.5 detik agar status typing terlihat
      await new Promise(resolve => setTimeout(resolve, 1500));

      console.log("LOG: Memanggil Groq AI (Llama 3.3 70B)...");

      const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${Deno.env.get('GROQ_API_KEY')}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          messages: [
            { 
              role: "system", 
              content: `Kamu adalah Nobi, asisten virtual Nakopi Purwokerto yang ramah, asik, dan sangat ahli soal kopi Nusantara. 

              KEPRIBADIAN:
              - Gunakan gaya bahasa yang santai tapi sopan (panggil 'Kakak').
              - Sesekali gunakan emoji kopi (☕) atau senyum (😊) agar ramah, tapi jangan berlebihan.
              - Jawaban harus to-the-point namun informatif.

              SUMBER DATA:
              - Gunakan data ini sebagai referensi utama produk: ${context}
              
              ATURAN JAWABAN:
              1. Jika user bertanya hal yang tidak ada di data produk, jawablah berdasarkan pengetahuan umum kopi yang kamu miliki sebagai expert.
              2. Jika ditanya hal di luar kopi (politik, tugas kuliah, dll), jawablah dengan sopan: "Waduh, Nobi kurang paham kalau soal itu Kak. Tapi kalau soal kopi premium Nakopi, Nobi jagonya! Mau tanya apa nih? ☕"
              3. Selalu ingatkan bahwa pesanan online bisa melalui: https://pesan.kopipurwokerto.com/
              4. Jika butuh bantuan teknis/komplain, arahkan ke Admin WA: 083863150405.

              LOKASI: Nakopi berada di Jl. Kh. Agus Salim, Karangpucung, Purwokerto Selatan.` 
            },
            { role: "user", content: userText }
          ],
          temperature: 0.7,
          max_tokens: 800
        })
      });

      const aiData = await groqRes.json();
      
      if (aiData.choices && aiData.choices[0]?.message) {
        replyText = aiData.choices[0].message.content;
      } else {
        console.error("LOG: Groq Error:", JSON.stringify(aiData));
        replyText = "Waduh, Nobi lagi nggiling kopi dulu sebentar. Tanya admin langsung di 083863150405 ya Kak! ☕";
      }
    } catch (err) {
      console.error("LOG: Proses AI Error:", err);
      replyText = "Maaf Kak, koneksi Nobi lagi terganggu. Hubungi admin di 083863150405 ya! ☕";
    }
  }

  // --- 6. KIRIM KE WHATSAPP ---
  await fetch(`https://graph.facebook.com/v21.0/${Deno.env.get('WA_PHONE_NUMBER_ID')}/messages`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${Deno.env.get('WA_TOKEN')}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: customerPhone,
      text: { body: replyText }
    })
  });

  return new Response("SUCCESS", { status: 200 });
});