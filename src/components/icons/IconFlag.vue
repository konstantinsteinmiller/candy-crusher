<template lang="pug">
  //- Surrender: a white flag. Solid white so it reads at HUD size against the
  //- dark playfield, and so it matches the mute / pause glyphs it sits beside.
  //- Sized by the caller via a `class="w-N h-N"` utility, same convention as the
  //- other icon components.
  svg(
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
  )
    //- The pole.
    path(d="M6 3v18" stroke="#eaf6ff" stroke-width="2" stroke-linecap="round")
    //- The flag itself, waving.
    path(
      d="M6 4.5h10.5c1 0 1.4.6.9 1.4l-1.6 2.5c-.3.5-.3 1 0 1.5l1.6 2.5c.5.8.1 1.4-.9 1.4H6z"
      fill="#eaf6ff"
    )
</template>
