# Current Website Audit: littlespartans.co.in

_Audited 28 Nov 2026 by fetching the live pages._

## 1. Business summary
- **Brand:** Little Spartans (VADR Active Learning, Chennai). CEO / founder: Vimal Menon (also runs EDIT Hybrid Fitness).
- **What they do:** sports-based holistic child development for ages 1.5 to 10 years.
- **Programs:**
  - Multi-Sports, split into age groups: Graspers (1.5–2.5), Movers (2.5–3.5), Gamers (3.5–5), Teamers (5–7), Players (7–9)
  - Little Flippers (Gymnastics)
  - Little Yogis (Yoga)
  - The Art of Falling (Judo)
  - Holiday and Summer Camps
  - Birthday parties and events
  - **B2B School / Pre-school program**
- **Centres:** KK Nagar (Head Office), Kilpauk (Edit Hybrid Fitness), Anna Nagar (Little Peepal Montessori), Mahalingapuram, Kolathur (The Turf Tales). T Nagar and Adyar also appear in the menu and gallery.
- **Contact:** +91 6382092919 / 6382092918, hello@littlespartans.co.in. Hours: Mon–Sat 9–8, Sun 10–8.

## 2. Current sitemap
| Page | URL | Notes |
|---|---|---|
| Home | / | Hero section, why us, programs, CTA "Book a Free Demo" |
| About Us / Team | /about-1 | Vision and founders |
| After-School Program | /graspers-1-5-years-to | Age groups (URL slug is misleading) |
| Class Schedule | /class-schedule-1 | **Almost empty**: only centre names, no real schedule |
| Holiday Camp | /holiday-camp | Registration link plus snippets from Sep 2023 (stale) |
| Summer Camps | /events | 2026 camps at KK Nagar and Kilpauk, dates and timings |
| Events & Parties / Book Demo | /copy-of-register-now | **Title says "Book a Free Demo" but the content is birthday parties** |
| School Program | /school-program | B2B pitch for pre-schools |
| Careers | /careers | Application form |
| Gallery | /gallery | Wix Pro Gallery plus Instagram |
| Blog | /blog | 3 posts |
| Contact | /contact-us | Form plus centre addresses |
| Privacy Policy | /about-7 | Under the IT Act 2000; needs a DPDP 2023 update |

## 3. Tech stack
- **Wix.com Website Builder** with Wix Velo code enabled.
- Facebook Pixel (`fbq`), Google gtag, WhatsApp link, Instagram and Facebook links.
- Every page is **800 KB – 1 MB of HTML**, before images. That is heavy and slow on mobile.

## 4. SEO issues
- Only the home page and the demo page have a meta description. **11 of 13 pages have none.**
- Most pages have **no H1**, and the About page has 3 H1s.
- URL slugs are bad: `about-7` is the privacy policy, `copy-of-register-now` is the party page, `graspers-1-5-years-to` is the program page.
- The home title is keyword-stuffed: "Kids Football| Kids Sports|Birthdays".
- The footer says "©2018" (outdated).
- There is no LocalBusiness or schema markup per centre location.

## 5. UX / content weaknesses
- The Class Schedule page has no schedule. This is the most important page for parents.
- The demo booking flow is unclear (the page shows party content).
- Centre lists don't match: the menu shows KK Nagar / Kilpauk / T Nagar, but Contact shows 5 different centres.
- Holiday camp content is from 2023.
- There is no parent login, no online payment, and no automatic capture of enquiries into a CRM.
- Typos: "Muti-Sports", "Gymanstics", "Advancee".

## 6. Opportunities for the new site
1. Move from Wix to a custom **Next.js** site that is fast, SEO-friendly, and shares one codebase with the portals.
2. A real **class schedule** pulled from the database (centre → program → age → batch timings).
3. **Demo booking** with a slot picker. Each booking goes straight into the lead funnel and triggers a WhatsApp confirmation.
4. One landing page per centre (local SEO: "kids sports KK Nagar").
5. One landing page per program and age group.
6. Separate pages for birthday parties and venue bookings, each with its own enquiry flow.
7. Parent / Coach / Admin login from the header.
8. Privacy policy and T&C updated for the DPDP Act 2023.
9. Keep the blog for SEO, migrate the 3 existing posts, and set up 301 redirects from old URLs.
