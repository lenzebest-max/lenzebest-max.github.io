try{if((localStorage.getItem('theme')??(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'))==='dark')document.documentElement.dataset.theme='dark'}catch{}
