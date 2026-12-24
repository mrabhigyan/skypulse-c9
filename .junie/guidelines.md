# JetBrains Junie Coding Guidelines (`skypulse-c9`)

- **Language & Modules**: Standard ES2023 Modules (`"type": "module"`), zero runtime npm dependencies for instant offline PWA caching and zero supply-chain surface.
- **Static Analysis (`JetBrains Qodana`)**: Keep cyclomatic complexity low, avoid unused variables/imports, guard all `localStorage` and `BroadcastChannel` calls for headless Node test compatibility, and use explicit numeric bounds (`clamp`) on all physics delta-times (`dt <= 0.05s`) to prevent tab-switch tunneling.
- **Performance Budget**: Maintain `>= 60 FPS` (`< 4 ms` CPU frame budget at `1920x1080`). Cap active particle sparks to `220` items and avoid per-frame DOM allocations during `PLAYING` state.
