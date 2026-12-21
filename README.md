# JavaScript Projects

Five small statistics and data tools written in plain JavaScript, HTML and CSS. There is no build step and no framework. Each tool runs entirely in the browser.

| Project | What it does | Highlights |
|---|---|---|
| [Sampling Simulator](sampling-simulator/) | Draws samples from a synthetic population of 2,000 households and compares simple random, stratified and cluster designs | Canvas drawing of the population, Monte Carlo simulation, design effect, confidence interval coverage |
| [Statistics Calculator](stats-calculator/) | Summary statistics, confidence interval for a mean, one-sample t-test and Welch two-sample t-test | Own implementation of the t distribution, checked against SciPy |
| [CGPA Calculator](cgpa-calculator/) | GPA and CGPA on the Nigerian 5.0 scale, degree classification and a target planner | Saves to `localStorage`, dynamic forms, works from score or grade |
| [Economy Dashboard](economy-dashboard/) | Inflation, exchange rate, GDP growth and unemployment for Nigeria and other countries | World Bank open data API, one-day cache, country comparison, CSV upload and download |
| [Sample Size Calculator](sample-size-calculator/) | Required sample size for a proportion, a mean or a comparison of two proportions, with the working shown | Finite population correction, design effect, non-response |

## Run it

The pages are static files. Either open `index.html` in a browser, or serve the folder to avoid any browser restrictions on local files:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Publish it on GitHub Pages

1. Push this folder to a GitHub repository.
2. In the repository, open **Settings**, then **Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, select the `main` branch and the `/ (root)` folder, and save.
4. After a minute the site is live at `https://YOUR_USERNAME.github.io/REPOSITORY_NAME/`.

## Structure

```
index.html              landing page
assets/style.css        shared styles (light and dark themes)
assets/statlib.js       normal and t distribution functions, shared by three projects
lib/chart.umd.js        Chart.js 4.4.1 (MIT licence), included so the pages work without a CDN
<project>/index.html    one folder per project, each with its own app.js
```

## Notes

- **Statistics library.** `assets/statlib.js` implements the Student t distribution (via the incomplete beta function) and the inverse normal. Its quantiles and p-values agree with SciPy to at least 9 decimal places.
- **Sampling Simulator data is synthetic.** The population is generated in the browser from a seeded random number generator, so the true mean is known exactly.
- **Economy Dashboard** loads figures live from the World Bank open data API (annual data, usually one to two years behind). Responses are cached in the browser for 24 hours. If the service cannot be reached, a message is shown and your own CSV can still be charted.
- **CGPA Calculator** uses the common 5.0 scale (A 70-100 is 5 points down to F below 40 is 0) and the usual classification bands. Institutions differ slightly, so check your own department's scale.
- Everything was tested in a real browser (Chromium) at desktop and phone widths, in light and dark mode.

## Licence

Code in this repository: MIT. Chart.js is included under its own MIT licence (`lib/chart.LICENSE.md`).
