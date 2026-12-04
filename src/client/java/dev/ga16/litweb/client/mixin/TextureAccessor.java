package dev.ga16.litweb.client.mixin;

import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
//? if >=1.21.11 {
import org.spongepowered.asm.mixin.gen.Accessor;

@Mixin(targets = "net.minecraft.client.renderer.rendertype.RenderSetup$TextureBinding")
public interface TextureAccessor {
	@Accessor("location")
	Identifier litweb$location();
}
//?} else {
/*import java.util.Optional;
import org.spongepowered.asm.mixin.gen.Invoker;

@Mixin(targets = "net.minecraft.client.renderer.RenderStateShard$EmptyTextureStateShard")
public interface TextureAccessor {
	@Invoker("cutoutTexture")
	Optional<Identifier> litweb$cutoutTexture();
}
*///?}
