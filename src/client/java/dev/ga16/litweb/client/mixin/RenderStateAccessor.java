package dev.ga16.litweb.client.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;
//? if >=1.21.11 {
import java.util.Map;
import net.minecraft.client.renderer.rendertype.RenderSetup;

@Mixin(RenderSetup.class)
public interface RenderStateAccessor {
	@Accessor("textures")
	Map<String, ?> litweb$textures();

	@Accessor("useLightmap")
	boolean litweb$useLightmap();
}
//?} else {
/*import com.google.common.collect.ImmutableList;
import net.minecraft.client.renderer.RenderStateShard;

@Mixin(targets = "net.minecraft.client.renderer.RenderType$CompositeState")
public interface RenderStateAccessor {
	@Accessor("states")
	ImmutableList<RenderStateShard> litweb$states();
}
*///?}
