// English source bundle. Single source of truth for translation keys — every
// new player-facing string gets a key here first; the per-language files in
// this folder mirror the shape. Vite ships each non-English locale as its own
// lazy chunk (see `src/i18n/index.ts`).
export default {
  'gameName': 'Candy Crusher',
  'cancel': 'Cancel',
  'close': 'Close',
  'ok': 'Ok',
  'continue': 'Continue',
  'tapToContinue': 'Tap to continue',
  'clickToContinue': 'Click to continue',
  'rewards': 'REWARDS',
  'tip': 'Tip',
  'crazyGamesOnly': 'This game is only available on',
  'startTouch': 'Tap to Start',
  'startDesktop': 'Click to Start',
  'hud': {
    'level': 'Level',
    'pause': 'Pause',
    'changeLevel': 'Change level',
    'tapToStart': 'Tap to Start',
    'hint': 'Move onto the candy’s lane, then spin the cube so its colour is on top!'
  },
  'controls': {
    'title': 'Controls',
    'moveLeft': 'Move left',
    'moveRight': 'Move right',
    'moveLane': 'Change lane',
    'turnRight': 'Turn cube right',
    'turnLeft': 'Turn cube left',
    'space': 'Space',
    'lmb': 'L-Click',
    'rmb': 'R-Click',
    'swipe': 'Swipe',
    'tap': 'Tap'
  },
  'levelSelect': {
    'title': 'Levels',
    'subtitle': 'Replay any level you have beaten to chase a missing star.',
    'starsCollected': 'stars collected'
  },
  'praise': {
    'nice': 'NICE',
    'great': 'GREAT!',
    'excellent': 'EXCELLENT!',
    'soClose': 'SO CLOSE!',
    'comboSaved': 'COMBO SAVED!',
    'shielded': 'SHIELDED!',
    'boom': 'BOOM!'
  },
  'tutorial': {
    'catchThis': 'Catch this one',
    'stepLane': 'Move into its lane',
    'stepColor': 'Turn its colour up'
  },
  'daily': {
    'title': 'Daily Challenge',
    'badge': 'Daily',
    'oneShot': 'One attempt per day — come back tomorrow',
    'comeBack': 'Next challenge in {t}'
  },
  'endless': {
    'title': 'Endless',
    'badge': 'Endless',
    'survived': 'Survived',
    'newRecord': 'NEW RECORD!',
    'runOver': 'RUN OVER'
  },
  'boosters': {
    'title': 'Boosters',
    'names': {
      'slowmo': 'Slow-Mo',
      'shield': 'Shield',
      'autopilot': 'Auto-Pilot'
    },
    'descriptions': {
      'slowmo': 'Candy falls 25% slower for the whole level.',
      'shield': 'Absorbs one extra miss before you fail.',
      'autopilot': 'Catches the first 3 candies for you.'
    }
  },
  'skins': {
    'title': 'Cube Skins',
    'subtitle': 'Spend coins to restyle your cube. The four catch colours never change.',
    'equip': 'Equip',
    'equipped': 'Equipped',
    'names': {
      'neon': 'Neon',
      'chrome': 'Chrome',
      'candy': 'Candy Gloss',
      'shadow': 'Shadow',
      'gold': 'Gold',
      'holo': 'Holo'
    }
  },
  'starChests': {
    'title': 'Star Rewards'
  },
  'result': {
    'completed': 'COMPLETED!',
    'failed': 'FAILED',
    'cleared': 'Level Cleared',
    'nice': 'Nice!',
    'excellent': 'Excellent!',
    'flawless': 'Flawless — not a single miss!',
    'score': 'Score',
    'earned': 'Earned',
    'outOfMisses': 'You ran out of tries',
    'continueAd': 'Watch & Continue',
    'retry': 'Retry',
    'home': 'Home',
    'next': 'Next Level',
    'doubleCoins': '2× Coins',
    'doubled': 'Coins doubled!',
    'missionsDone': '{n} mission ready',
    'achievementsDue': '{n} award ready'
  },
  'ads': {
    'watch': 'Watch',
    'revive': 'Revive',
    'doubleCoins': '2× Coins',
    'plusCoins': '+{n} coins'
  },
  'achievements': {
    'title': 'Achievements',
    'subtitle': 'Hit lifetime milestones to earn coins.',
    'claim': 'Claim',
    'claimed': 'Claimed',
    'progress': '{c} / {t}',
    'items': {
      'catches100': {
        'name': 'Sweet Tooth',
        'desc': 'Catch 100 candies in total.'
      },
      'catches500': {
        'name': 'Candy Hoarder',
        'desc': 'Catch 500 candies in total.'
      },
      'catches2k': {
        'name': 'Sugar Rush',
        'desc': 'Catch 2,000 candies in total.'
      },
      'catches10k': {
        'name': 'Candy Crusher',
        'desc': 'Catch 10,000 candies in total.'
      },
      'level5': {
        'name': 'Getting Started',
        'desc': 'Reach level 5.'
      },
      'level11': {
        'name': 'Prism Master',
        'desc': 'Reach level 11.'
      },
      'level24': {
        'name': 'Neon Legend',
        'desc': 'Reach level 24.'
      },
      'clears25': {
        'name': 'Clearing House',
        'desc': 'Clear 25 levels in total.'
      },
      'clears100': {
        'name': 'Centurion',
        'desc': 'Clear 100 levels in total.'
      },
      'perfect1': {
        'name': 'Spotless',
        'desc': 'Clear a level without a single miss.'
      },
      'perfect10': {
        'name': 'Precision',
        'desc': 'Clear 10 levels flawlessly.'
      },
      'perfect30': {
        'name': 'Untouchable',
        'desc': 'Clear 30 levels flawlessly.'
      },
      'combo15': {
        'name': 'On a Roll',
        'desc': 'Reach a 15-catch combo.'
      },
      'combo30': {
        'name': 'Unstoppable',
        'desc': 'Reach a 30-catch combo.'
      },
      'coins5k': {
        'name': 'Coin Collector',
        'desc': 'Earn 5,000 coins in total.'
      }
    }
  },
  'missions': {
    'title': 'Daily Missions',
    'subtitle': 'Complete goals each day for coins.',
    'claim': 'Claim',
    'done': 'Claimed',
    'types': {
      'coins': 'Earn {n} coins today',
      'catches': 'Catch {n} candies today',
      'combo': 'Reach a {n}-catch combo',
      'clears': 'Clear {n} levels today',
      'perfects': 'Clear {n} levels flawlessly'
    }
  },
  'battlePass': {
    'title': 'Battle Pass',
    'progress': '{current} / {total}',
    'daysLeft': '{n}d left',
    'maxed': 'BATTLE PASS COMPLETE',
    'xpProgress': '{current} / {total} XP',
    'howToEarn': 'How to earn XP',
    'perAttempt': 'per level played',
    'perStageFinish': 'per level cleared',
    'unlockHint': 'Reach {n} XP to unlock the next reward — unclaimed rewards stay until you tap them.'
  },
  'dailyRewards': {
    'title': 'Daily Rewards',
    'subtitle': 'Sign in every day to keep your streak.',
    'day': 'Day {n}',
    'dayShort': 'D{n}'
  },
  'options': {
    'surrender': 'Surrender',
    'title': 'Options',
    'general': 'General',
    'audio': 'Audio',
    'language': 'Language',
    'difficulty': 'Difficulty',
    'soundEffects': 'Sound Effects',
    'music': 'Music',
    'musicTrack': 'Music Track',
    'musicTracks': {
      'cozy': 'Cozy Harmony',
      'trance': 'Trance Tunnel'
    },
    'close': 'Save & Close',
    'difficulties': {
      'easy': 'Easy',
      'medium': 'Medium',
      'hard': 'Hard'
    },
    'difficultyHints': {
      'easy': 'Candies fall slower — more time to react.',
      'medium': 'The standard, balanced pace.',
      'hard': 'Candies fall faster — tighter, more precise timing.'
    }
  },
  'adsBlocked': {
    'title': 'Couldn\'t show ad',
    'body': 'We tried to show you a video so you could earn your reward, but something on your browser is blocking ads.',
    'allowPrefix': 'Please allow ads on',
    'allowSuffix': '(or pause your ad-blocker for this game) and try again.',
    'gotIt': 'Got it'
  },
  'saveStatus': {
    'restoredTitle': 'Cloud save restored',
    'restoredBody': '+{n} bonus coins for the recovery',
    'tap': 'tap',
    'pausedTitle': 'Cloud sync paused',
    'pausedBody': 'Playing offline. Your progress is saved here.',
    'retry': 'Retry',
    'dismiss': 'dismiss'
  },
  'loading': {
    'tooLong': 'Loading taking too long? Try disabling your ad blocker and refresh.'
  },
  'license': {
    'denied': 'Access Denied: Please purchase a license.'
  }
}
