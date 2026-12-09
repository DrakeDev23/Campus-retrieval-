> **Historical design notes.** This file describes an earlier stage of the frontend and is not kept up to date. Commands, ports, routes and deployment steps here may be wrong. `frontend/README.md` is the current reference.

# Campus Retrieval Frontend - Quick Start Guide

## Prerequisites

- **Node.js**: v18 or higher
- **npm**: v9 or higher
- **Backend API**: Running and accessible
- **Clerk Account**: For authentication

## Installation

```bash
# Clone the repository (if not already)
cd /path/to/campus-retrieval/frontend

# Install dependencies
npm install
```

## Configuration

Create a `.env.local` file in the frontend directory:

```bash
# API endpoint (backend server)
VITE_API_URL=http://localhost:8080

# Clerk authentication (get from clerk.com dashboard)
VITE_CLERK_PUBLISHABLE_KEY=pk_test_xxx
```

### Getting Clerk Keys

1. Go to [clerk.com](https://clerk.com)
2. Create an account / sign in
3. Create a new application
4. Enable Email + OAuth providers (Google, GitHub, etc.)
5. Copy the **Publishable Key** to `.env.local`
6. Add `http://localhost:5173` to allowed redirect URLs

## Development

```bash
# Start dev server (with hot reload)
npm run dev

# Server will start at http://localhost:5173
```

The dev server includes:
- ⚡ Hot module replacement (HMR)
- 🔄 Auto-reload on file changes
- 🐛 Source maps for debugging

## Building for Production

```bash
# Build optimized production bundle
npm run build

# Output will be in /dist directory
```

Build output:
- Minified and optimized JavaScript
- Compressed CSS
- Code splitting by route
- Asset hashing for caching

## Preview Production Build

```bash
# Build and preview
npm run build
npm run preview

# Preview server will start at http://localhost:4173
```

## Project Structure

```
frontend/
├── public/              # Static assets (served as-is)
│   ├── uc.jpg          # Hero image
│   └── uc-tigers-mascot.gif
├── src/
│   ├── api/            # API client and services
│   ├── auth/           # Authentication (Clerk)
│   ├── components/     # Shared components
│   ├── constants/      # Enums and catalogs
│   ├── features/       # Feature-specific components
│   ├── routes/         # Route definitions
│   ├── utils/          # Utility functions
│   ├── App.jsx         # Root component
│   ├── index.css       # Global styles
│   └── main.jsx        # Entry point
├── .env.local          # Local environment variables (create this)
├── index.html          # HTML template
├── package.json        # Dependencies and scripts
├── tailwind.config.js  # Tailwind configuration
└── vite.config.js      # Vite configuration
```

## Available Scripts

```bash
npm run dev         # Start dev server
npm run build       # Build for production
npm run preview     # Preview production build
npm run lint        # Run ESLint
```

## Common Tasks

### Add a New Page

1. Create component in `src/features/[domain]/`
2. Add route in `src/routes/Router.jsx`
3. Add route constant in `src/routes/paths.js`
4. Add navigation link if needed

### Add a New API Endpoint

1. Add service function in `src/api/services/[domain]Service.js`
2. Add query key in `src/api/queryKeys.js`
3. Use with `useQuery` or `useMutation` in component

### Add a New Component

1. Create component in `src/components/[category]/`
2. Export from `src/components/[category]/index.js`
3. Import and use in feature components

### Update Styles

1. Modify Tailwind classes in component
2. For global styles, edit `src/index.css`
3. For design tokens, edit `src/components/ui/styles.js`

## Testing

### Manual Testing Checklist

- [ ] Sign in as student
- [ ] Browse items
- [ ] Submit a claim
- [ ] Check "My Claims"
- [ ] Sign out and sign in as admin
- [ ] Record a new item
- [ ] Review the claim
- [ ] Approve the claim
- [ ] Confirm handover

### Test Users

Create test users in Clerk dashboard or via sign-up flow:

**Student:**
- Email: `student@example.com`
- Role: `student` (default)

**Admin:**
- Email: `admin@example.com`
- Role: `administrator` (set via Clerk metadata or backend)

## Troubleshooting

### "Cannot connect to API"

- ✅ Check `.env.local` has correct `VITE_API_URL`
- ✅ Ensure backend server is running
- ✅ Check browser console for CORS errors
- ✅ Verify network tab shows requests to correct URL

### "Authentication error"

- ✅ Check `.env.local` has valid Clerk key
- ✅ Ensure Clerk app is configured correctly
- ✅ Clear browser cookies and retry
- ✅ Check Clerk dashboard for user/session issues

### "Module not found"

- ✅ Run `npm install` again
- ✅ Delete `node_modules` and reinstall
- ✅ Check import paths are correct
- ✅ Restart dev server

### "Build fails"

- ✅ Run `npm run lint` to check for errors
- ✅ Check all imports are valid
- ✅ Ensure all dependencies are installed
- ✅ Check Vite/Node version compatibility

### "Photos don't load"

- ✅ Ensure backend returns valid presigned URLs
- ✅ Check S3 bucket permissions
- ✅ Verify CORS configuration on S3
- ✅ Check browser console for 403 errors

### "Styles look broken"

- ✅ Ensure Tailwind CSS is processing correctly
- ✅ Check `tailwind.config.js` content paths
- ✅ Restart dev server after config changes
- ✅ Clear browser cache

## Environment Variables Reference

| Variable | Required | Example | Description |
|----------|----------|---------|-------------|
| `VITE_API_URL` | Yes | `http://localhost:8080` | Backend API base URL |
| `VITE_CLERK_PUBLISHABLE_KEY` | Yes | `pk_test_xxx` | Clerk publishable key |

**Note**: All Vite env vars must start with `VITE_` to be exposed to the client.

## Browser DevTools Tips

### React DevTools
- Install React DevTools extension
- Inspect component props and state
- View component tree

### Network Tab
- Monitor API requests/responses
- Check response times
- Debug CORS issues
- Verify request headers

### Console
- Check for errors and warnings
- Use `console.log()` for debugging
- Monitor query cache with React Query DevTools

## Deployment

### Vercel (Recommended)

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel

# Set environment variables in Vercel dashboard
```

### Netlify

```bash
# Install Netlify CLI
npm i -g netlify-cli

# Build and deploy
npm run build
netlify deploy --prod --dir=dist
```

### Traditional Hosting

```bash
# Build
npm run build

# Upload /dist directory to web server
# Configure server to serve index.html for all routes (SPA mode)
```

### Nginx Configuration

```nginx
server {
  listen 80;
  server_name your-domain.com;
  root /var/www/campus-retrieval/dist;
  index index.html;

  location / {
    try_files $uri $uri/ /index.html;
  }
}
```

## Production Checklist

Before deploying to production:

- [ ] Update `VITE_API_URL` to production backend
- [ ] Update `VITE_CLERK_PUBLISHABLE_KEY` to production key
- [ ] Test build: `npm run build && npm run preview`
- [ ] Run accessibility audit (Lighthouse)
- [ ] Test on mobile devices
- [ ] Test on different browsers
- [ ] Set up error monitoring (Sentry, etc.)
- [ ] Configure CDN for static assets
- [ ] Enable HTTPS
- [ ] Set up CI/CD pipeline

## Getting Help

- **Documentation**: See `/FEATURES.md` for feature overview
- **API Reference**: See backend API documentation
- **Code Style**: Follow existing patterns
- **Issues**: Check browser console and network tab first

## Development Tips

1. **Use React DevTools** to inspect component state and props
2. **Use React Query DevTools** to debug data fetching (included in dev mode)
3. **Check Network Tab** for API errors
4. **Use ESLint** to catch common mistakes
5. **Follow existing patterns** for consistency
6. **Test responsive** design at different screen sizes
7. **Test with slow network** (Chrome DevTools throttling)

## Performance Tips

- Use `React.memo()` for expensive components
- Lazy load routes with `React.lazy()`
- Use `IntersectionObserver` for lazy image loading
- Keep query staleTime balanced (not too short, not too long)
- Use pagination instead of loading all data at once
- Optimize images before uploading

## Accessibility Tips

- Always include `alt` text on images
- Use semantic HTML (`nav`, `main`, `article`, etc.)
- Include ARIA labels for screen readers
- Ensure keyboard navigation works
- Test with screen reader (VoiceOver, NVDA)
- Maintain proper color contrast (WCAG AA)

---

**Happy coding! 🚀**
