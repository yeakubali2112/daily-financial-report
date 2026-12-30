# FlyOval – Daily Financial Report (Google Sheet সেটআপ গাইড)

এই ওয়েবসাইটে আপনি যখনই কোনো নতুন লেনদেন **যোগ**, **এডিট (আপডেট)** বা **ডিলিট** করবেন, তা স্বয়ংক্রিয়ভাবে আপনার নিজের **Google Sheet**-এ সেভ ও আপডেট হয়ে যাবে।

---

## কীভাবে আপনার Google Sheet যুক্ত করবেন (মাত্র ২ মিনিট)

1. আপনার যেকোনো একটি **Google Sheet** খুলুন (অথবা Google Drive-এ একটি নতুন Google Sheet তৈরি করুন)।
2. উপরের মেনু থেকে **Extensions** > **Apps Script** ক্লিক করুন।
3. Apps Script এডিটরে আগে থেকে থাকা সব কোড মুছে ফেলে এই প্রজেক্টের `Code.gs` ফাইলের পুরো কোডটি পেস্ট করুন এবং **Save (Ctrl+S)** করুন।
4. উপরের ডানদিকে **Deploy** > **New deployment** বাটনে ক্লিক করুন।
5. **Select type** (গিয়ার আইকন) থেকে **Web app** সিলেক্ট করুন।
6. নিচের সেটিংসগুলো দিন:
   - **Execute as**: `Me` (আপনার ইমেইল)
   - **Who has access**: `Anyone`
7. **Deploy** বাটনে ক্লিক করুন। প্রথমবার **Authorize access** চাইলে আপনার Google অ্যাকাউন্ট দিয়ে `Allow` করুন। *(যদি "Google hasn't verified this app" দেখায়, তাহলে `Advanced` > `Go to ... (unsafe)` > `Allow` ক্লিক করুন।)*
8. ডেপ্লয় হয়ে গেলে যে **Web app URL** (`https://script.google.com/macros/s/.../exec`) পাবেন, সেটি কপি করুন।
9. এবার ওয়েবসাইটের (**http://localhost:5500**) উপরে **Google Sheet যুক্ত করুন** বাটনে ক্লিক করে URL-টি পেস্ট করুন, **সংযোগ পরীক্ষা করুন** ক্লিক করুন এবং **সংরক্ষণ করুন** দিন।

---

ব্যস! এরপর থেকে আপনি **নতুন লেনদেন যোগ করুন**, **এডিট** বা **ডিলিট** যাই করুন না কেন, সরাসরি আপনার ওই Google Sheet-এর `Daily_Financial_Report` ট্যাবে অটোমেটিক সেভ ও আপডেট হয়ে যাবে।
