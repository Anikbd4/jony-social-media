# Render Free Deploy — Anik Social

## কী লাগবে
1. GitHub account (Render-এর free web service deploy করতে Git repository connect করতে হবে)।
2. MongoDB Atlas-এর free database এবং connection string।
3. OTP email পাঠাতে চাইলে Gmail App Password। না দিলে OTP server log-এ development fallback হিসেবে দেখা যাবে—production-এ এটি নিরাপদ/ব্যবহারযোগ্য পদ্ধতি নয়।

## Deploy
1. ZIP extract করে `Anik-social-media--main` ফোল্ডারের সব ফাইল একটি নতুন GitHub repository-তে upload করুন।
2. Render-এ লগইন করে **New → Blueprint** নির্বাচন করে repository connect করুন।
3. Render `render.yaml` পড়ে service তৈরি করবে। `MONGO_URI`, `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM`-এর মান Render Dashboard → Environment-এ দিন।
4. `MONGO_URI`-তে Atlas connection string দিন; database user/password এবং Network Access ঠিকভাবে configure করুন।
5. Deploy শেষ হলে `https://আপনার-service.onrender.com/api/health` খুলুন। `{"ok":true,"app":"Anik"}` এলে server চালু।

## গুরুত্বপূর্ণ সীমাবদ্ধতা
- Render Free service idle থাকলে sleep করতে পারে; প্রথম request-এ চালু হতে সময় লাগতে পারে।
- Render-এর free web service filesystem স্থায়ী নয়। এই project-এর `uploads/` ফোল্ডারে রাখা ছবি/ভিডিও/ফাইল redeploy/restart-এ হারিয়ে যেতে পারে। স্থায়ী upload-এর জন্য Cloudinary বা অন্য object storage যুক্ত করতে হবে।
- MongoDB Atlas-এ database রাখুন; Render local filesystem-এ database রাখবেন না।
- Free plan-এ সবসময় online থাকার নিশ্চয়তা নেই।
- এই ZIP-এর বর্তমান কোডে `uploads/` local folder ব্যবহার হয়; তাই deploy হওয়া মানেই user-uploaded media স্থায়ীভাবে সংরক্ষিত হবে না।

## Environment variables
- `MONGO_URI` — MongoDB Atlas connection string (required)
- `JWT_SECRET` — দীর্ঘ random secret (Blueprint generate করার চেষ্টা করবে)
- `EMAIL_USER` — Gmail address (optional)
- `EMAIL_PASS` — Gmail App Password (optional)
- `EMAIL_FROM` — sender address (optional)
