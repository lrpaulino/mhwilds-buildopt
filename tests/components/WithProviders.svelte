<!--
  Envolve o componente testado nos provedores que o App normalmente fornece.
  As props viram estado reativo, como acontece com o estado da build no App.
-->
<script lang="ts" generics="P extends object">
  import { Tooltip } from 'bits-ui';
  import { untrack, type Component } from 'svelte';

  let { component: C, props }: { component: Component<P>; props: P } = $props();
  const state = $state(untrack(() => props));
</script>

<Tooltip.Provider>
  <C {...state} />
</Tooltip.Provider>
